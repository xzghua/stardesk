/**
 * 本地优先的同步（插件后台使用）：
 *
 *   每个平台的记录按「平台 → 存储位置」映射分组；每个存储位置（笔记仓库）独立同步：
 *   拉取：远端 head 变化 → 只拉变化的记录（首次整包）→ 按 updatedAt 合并进本地
 *   推送：outbox 中属于这个存储位置的记录 + 重新生成的 README → 一次提交
 *   冲突：推送时远端又有新提交 → 重新拉取合并后重试
 *   映射到「只存本机」的平台：记录只留在本地，不推送
 *
 * MCP 服务（AI 整理）写入的内容，也通过这里的"拉取"进入插件。
 */
import { browser } from 'wxt/browser';
import { LOCAL_STORE_ID, platformsOfStore, storeAccount, storeForPlatform, type AccountsConfig, type RemoteStore } from './accounts';
import { allRecords, db, getRecord, getRecordByRepoId, kvGet, kvSet, putRecord, stripLocal, type LiveRow, type OutboxItem } from './db';
import { GitHubClient } from './github-api';
import { DEFAULT_PLATFORM, recordKey, type RepoRecord, type RepoSnapshot } from './model';
import { recordFilePath } from './paths';
import { buildReadme } from './readme';
import { applyImportedStar, applyRename, applyUnstar, mergeRecords, serializeRecord } from './records';
import { ConflictError } from './remote-store';
import { getConfig, getToken } from './settings';
import { createBackend, headKey, type StoreBackend } from './store-backend';
import { forgeClientFor, importForgeStars } from './forge-sync';
import { PROJECT, compareVersions, type ExtUpdate } from './project';

export const SYNC_ALARM = 'gsn-sync';
export const LIVE_ALARM = 'gsn-live';
export const UPDATE_ALARM = 'gsn-update';
const MAX_BACKOFF_MIN = 60;

const outboxKey = (fullName: string, platform: string) => `repo:${recordKey(fullName, platform)}`;
const platformOf = (r: { platform?: string }) => r.platform ?? DEFAULT_PLATFORM;

export async function enqueueRecord(fullName: string, platform: string = DEFAULT_PLATFORM): Promise<void> {
  const key = outboxKey(fullName, platform);
  const now = Date.now();
  await db.transaction('rw', db.outbox, async () => {
    const existing = await db.outbox.where('key').equals(key).first();
    if (existing) await db.outbox.update(existing.id!, { enqueuedAt: now, nextAttemptAt: Math.min(existing.nextAttemptAt, now) });
    else await db.outbox.add({ key, enqueuedAt: now, tries: 0, nextAttemptAt: now });
  });
}

// ───────────────────────── 待删除的旧文件（改名） ─────────────────────────

const deletesKey = (storeId: string) => `pendingDeletes:${storeId}`;
/** 旧版只有一个笔记仓库，待删除列表存在 'pendingDeletes' */
const LEGACY_DELETES = 'pendingDeletes';
const LEGACY_STORE_ID = 'github-main';

async function getDeletes(storeId: string): Promise<string[]> {
  const list = (await kvGet<string[]>(deletesKey(storeId))) ?? [];
  if (storeId !== LEGACY_STORE_ID) return list;
  const legacy = (await kvGet<string[]>(LEGACY_DELETES)) ?? [];
  return [...new Set([...list, ...legacy])];
}

async function setDeletes(storeId: string, list: string[]): Promise<void> {
  await kvSet(deletesKey(storeId), list);
  if (storeId === LEGACY_STORE_ID) await kvSet(LEGACY_DELETES, []);
}

/** 仓库改名后，笔记仓库里旧文件需要删除（下次同步时一并提交） */
async function markDeleted(oldFullName: string, platform: string): Promise<void> {
  const store = storeForPlatform(await getConfig(), platform);
  if (store.id === LOCAL_STORE_ID) return;
  const list = await getDeletes(store.id);
  const path = recordFilePath({ fullName: oldFullName, platform });
  if (!list.includes(path)) await setDeletes(store.id, [...list, path]);
}

/**
 * 记录仓库改名：本地换成新名字（旧名字记入 formerNames），并安排删除笔记仓库里的旧文件。
 * 返回改名后的记录；名字没变返回原记录。
 */
export async function recordRename(rec: RepoRecord, newFullName: string): Promise<RepoRecord> {
  if (rec.fullName === newFullName) return rec;
  const platform = platformOf(rec);
  const next = applyRename(rec, newFullName, new Date().toISOString());
  await putRecord(next, rec.fullName);
  if (rec.fullName.toLowerCase() !== newFullName.toLowerCase()) {
    await markDeleted(rec.fullName, platform);
    const live = await db.live.get(recordKey(rec.fullName, platform));
    if (live) {
      await db.live.delete(live.key);
      await db.live.put({ ...live, key: recordKey(newFullName, platform) });
    }
  }
  await enqueueRecord(next.fullName, platform);
  return next;
}

/**
 * 等待推送的条数。映射到「只存本机」的平台不算 —— 它们留在 outbox 里，
 * 以后改成存到笔记仓库时会自动推上去。
 */
export async function pendingCount(): Promise<number> {
  const cfg = await getConfig();
  let n = 0;
  for (const item of await db.outbox.toArray()) {
    const r = await db.repos.get(item.key.slice('repo:'.length));
    if (r && storeForPlatform(cfg, platformOf(r)).id !== LOCAL_STORE_ID) n++;
  }
  return n;
}

// ───────────────────────── 同步 ─────────────────────────

export interface SyncResult {
  pushed: number;
  pulled: number;
  skipped?: string;
  error?: string;
}

let running: Promise<SyncResult> | null = null;

/** 拉取 + 推送。并发调用复用同一次执行。 */
export function sync(): Promise<SyncResult> {
  running ??= doSync().finally(() => {
    running = null;
  });
  return running;
}

async function doSync(): Promise<SyncResult> {
  const cfg = await getConfig();
  const result: SyncResult = { pushed: 0, pulled: 0 };

  const stores = usedStores(cfg);
  if (!stores.length) {
    await kvSet('lastSyncError', null);
    return { ...result, skipped: '尚未配置笔记仓库' };
  }

  const errors: string[] = [];
  for (const store of stores) {
    try {
      const backend = createBackend(store, storeAccount(cfg, store));
      const r = await syncStore(cfg, backend);
      result.pushed += r.pushed;
      result.pulled += r.pulled;
      await kvSet(`syncError:${store.id}`, null);
    } catch (e) {
      const msg = stores.length > 1 ? `${store.label}：${errMsg(e)}` : errMsg(e);
      errors.push(msg);
      await kvSet(`syncError:${store.id}`, errMsg(e));
      await backoff(cfg, store, msg);
    }
  }

  if (errors.length) {
    result.error = errors.join('；');
    await kvSet('lastSyncError', result.error);
  } else {
    await kvSet('lastSyncAt', new Date().toISOString());
    await kvSet('lastSyncError', null);
  }
  return result;
}

/** 至少有一个平台映射到的远端存储位置 */
function usedStores(cfg: AccountsConfig): RemoteStore[] {
  return cfg.stores.filter((s) => platformsOfStore(cfg, s.id).length > 0);
}

/** 属于这个存储位置的 outbox 条目推迟重试（指数退避） */
async function backoff(cfg: AccountsConfig, store: RemoteStore, error: string): Promise<void> {
  const due = await db.outbox.where('nextAttemptAt').belowOrEqual(Date.now()).toArray();
  for (const item of due) {
    const r = await db.repos.get(item.key.slice('repo:'.length));
    if (!r || storeForPlatform(cfg, platformOf(r)).id !== store.id) continue;
    const tries = item.tries + 1;
    await db.outbox.update(item.id!, {
      tries,
      nextAttemptAt: Date.now() + Math.min(2 ** (tries - 1), MAX_BACKOFF_MIN) * 60_000,
      lastError: error,
    });
  }
}

async function syncStore(cfg: AccountsConfig, backend: StoreBackend): Promise<{ pushed: number; pulled: number }> {
  const store = backend.store;
  const platforms = new Set(platformsOfStore(cfg, store.id));
  const out = { pushed: 0, pulled: 0 };

  for (let attempt = 0; attempt < 3; attempt++) {
    const head = await backend.head();
    out.pulled += await pullInto(backend, head);

    const items: OutboxItem[] = [];
    const records: RepoRecord[] = [];
    for (const item of await db.outbox.where('nextAttemptAt').belowOrEqual(Date.now()).toArray()) {
      const r = await db.repos.get(item.key.slice('repo:'.length));
      if (!r || !platforms.has(platformOf(r))) continue;
      items.push(item);
      records.push(stripLocal(r));
    }
    const deletions = await getDeletes(store.id);
    if (!items.length && !deletions.length) break;

    const files = records.map((r) => ({ path: recordFilePath(r), content: serializeRecord(r) }));
    const storeRecords = (await allRecords()).filter((r) => platforms.has(platformOf(r)));
    files.push({ path: 'README.md', content: buildReadme(storeRecords, new Date().toISOString()) });
    const message = records.length === 1 ? `update: ${records[0]!.fullName}` : `update: ${records.length} 个项目`;

    try {
      const written = new Set(files.map((f) => f.path));
      // 只删除远端确实存在的旧文件（删不存在的路径会让整个提交失败）
      const toDelete: string[] = [];
      for (const p of deletions) if (!written.has(p) && (await backend.exists(p, head))) toDelete.push(p);
      const commit = await backend.commit(head, files, message, toDelete);
      await kvSet(headKey(store), commit);
      await setDeletes(store.id, (await getDeletes(store.id)).filter((p) => !deletions.includes(p)));
      out.pushed += records.length;
      // 推送期间又被修改过的条目（enqueuedAt 变了）保留，下次再推
      await db.transaction('rw', db.outbox, async () => {
        for (const item of items) {
          const fresh = await db.outbox.get(item.id!);
          if (fresh && fresh.enqueuedAt === item.enqueuedAt) await db.outbox.delete(item.id!);
        }
      });
      break;
    } catch (e) {
      if (e instanceof ConflictError) continue; // 重新拉取合并
      throw e;
    }
  }
  return out;
}

/** 把远端 head 相对上次同步的变化合并进本地；返回更新的条数 */
async function pullInto(backend: StoreBackend, head: string): Promise<number> {
  const key = headKey(backend.store);
  const last = await kvGet<string>(key);
  if (last === head) return 0;
  const remote = (last ? await backend.readChanged(last, head) : null) ?? (await backend.readAll(head));
  let updated = 0;
  for (const r of remote) {
    const platform = platformOf(r);
    // 别的设备 / AI 记录了改名：删掉本地旧名字下的记录，合并到新名字
    for (const old of r.formerNames) {
      const stale = await getRecord(old, platform);
      if (stale && recordKey(old, platform) !== recordKey(r.fullName, platform)) {
        await db.repos.delete(recordKey(old, platform));
        if (!(await getRecord(r.fullName, platform))) await putRecord(mergeRecords(applyRename(stale, r.fullName, stale.updatedAt), r));
      }
    }
    const local = await getRecord(r.fullName, platform);
    const merged = local ? mergeRecords(local, r) : r;
    if (!local || serializeRecord(merged) !== serializeRecord(local)) {
      await putRecord(merged);
      updated++;
    }
    // 本地比远端新（比如离线时改过）：确保会被推上去
    if (local && serializeRecord(merged) !== serializeRecord(r)) await enqueueRecord(merged.fullName, platform);
  }
  await kvSet(key, head);
  return updated;
}

/** 强制整包重新拉取（设置页"从笔记仓库导入"）：所有存储位置 */
export async function importFromRemote(): Promise<SyncResult> {
  const cfg = await getConfig();
  const stores = usedStores(cfg);
  if (!stores.length) throw new Error('请先配置令牌和笔记仓库');
  for (const s of stores) await kvSet(headKey(s), null);
  return sync();
}

// ───────────────────────── 导入历史 Star ─────────────────────────

export interface ImportProgress {
  page: number;
  scanned: number;
  added: number;
  updated: number;
  unstarred: number;
  done: boolean;
  error?: string;
}

/**
 * 拉取 GitHub 上的全部 Star（需要令牌有 Starring: Read 权限），
 * 补齐本地缺失的记录；全部拉完后，把本地标记为已 Star 但 GitHub 上已取消的记录标记为取消。
 */
export async function importStars(onProgress: (p: ImportProgress) => void): Promise<ImportProgress> {
  const token = await getToken();
  if (!token) throw new Error('请先在设置页填写令牌');
  const client = new GitHubClient(token);
  const p: ImportProgress = { page: 0, scanned: 0, added: 0, updated: 0, unstarred: 0, done: false };
  const seen = new Set<string>();
  const now = new Date().toISOString();

  for (let page = 1; ; page++) {
    p.page = page;
    const { items, hasNext } = await client.listStarred(page);
    for (const { starred_at, repo } of items) {
      p.scanned++;
      seen.add(recordKey(repo.full_name, DEFAULT_PLATFORM));
      const snapshot: RepoSnapshot = {
        capturedAt: now,
        source: 'import',
        description: repo.description,
        language: repo.language,
        topics: repo.topics ?? [],
        stars: repo.stargazers_count,
        license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : (repo.license?.name ?? null),
        defaultBranch: repo.default_branch,
        archived: repo.archived,
        version: { tag: null, sha: null },
      };
      let local = (await getRecordByRepoId(repo.id)) ?? (await getRecord(repo.full_name));
      // Star 之后改过名：先记录改名，避免出现两条
      if (local && local.fullName !== repo.full_name) local = await recordRename(local, repo.full_name);
      const next = applyImportedStar(local, starred_at, { repoId: repo.id, fullName: repo.full_name, snapshot }, now);
      if (next) {
        await putRecord(next);
        await enqueueRecord(next.fullName);
        if (local) p.updated++;
        else p.added++;
      }
      await upsertLive(recordKey(repo.full_name), {
        pushedAt: repo.pushed_at,
        archived: repo.archived,
        stars: repo.stargazers_count,
        description: repo.description,
        language: repo.language,
        topics: repo.topics ?? [],
      });
    }
    onProgress({ ...p });
    if (!hasNext || !items.length) break;
  }

  // GitHub 上已经取消、本地还标着已 Star 的
  const stale = await db.repos
    .where('status')
    .equals('starred')
    .filter((r) => platformOf(r) === DEFAULT_PLATFORM && !seen.has(r.key))
    .toArray();
  for (const r of stale) {
    const rec = await getRecord(r.fullName);
    if (!rec) continue;
    await putRecord(applyUnstar(rec, now));
    await enqueueRecord(rec.fullName);
    p.unstarred++;
  }

  p.done = true;
  onProgress({ ...p });
  return p;
}

// ───────────────────────── 最新版本 / 健康度 ─────────────────────────

const LIVE_TTL_MS = 24 * 3600_000;

async function upsertLive(key: string, patch: Partial<LiveRow>): Promise<void> {
  const prev = await db.live.get(key);
  await db.live.put({
    key,
    checkedAt: prev?.checkedAt ?? new Date(0).toISOString(),
    latestTag: prev?.latestTag ?? null,
    pushedAt: null,
    archived: false,
    stars: 0,
    description: null,
    language: null,
    topics: [],
    baselineTag: prev?.baselineTag ?? null,
    seenTag: prev?.seenTag ?? null,
    ...prev,
    ...patch,
  });
}

interface LiveInfo {
  fullName: string;
  latestTag: string | null;
  pushedAt: string | null;
  archived: boolean;
  stars: number;
  description: string | null;
  language: string | null;
  topics: string[];
}

type LiveFetcher = (fullName: string) => Promise<LiveInfo>;

/** 各平台查询仓库最新状态的方法；没有配置的非 GitHub 平台返回 null（跳过） */
async function liveFetcher(platform: string): Promise<LiveFetcher | null> {
  if (platform === DEFAULT_PLATFORM) {
    const client = new GitHubClient(await getToken());
    return async (fullName) => {
      const repo = await client.getRepo(fullName);
      const release = await client.getLatestRelease(repo.full_name).catch(() => null);
      return {
        fullName: repo.full_name,
        latestTag: release?.tag_name ?? null,
        pushedAt: repo.pushed_at,
        archived: repo.archived,
        stars: repo.stargazers_count,
        description: repo.description,
        language: repo.language,
        topics: repo.topics ?? [],
      };
    };
  }
  const client = await forgeClientFor(platform);
  if (!client) return null;
  return async (fullName) => {
    const repo = await client.getRepo(fullName);
    const latestTag = await client.getLatestTag(repo.fullName).catch(() => null);
    return { ...repo, latestTag };
  };
}

/**
 * 刷新一批仓库的最新 release、最近提交时间、是否归档（每次最多 limit 个，最久未检查的优先）。
 * 由后台 alarm 每小时调用，避免一次性打满 API 配额。
 */
export async function refreshLive(limit = 30): Promise<number> {
  const cutoff = Date.now() - LIVE_TTL_MS;
  const records = await db.repos.where('status').anyOf('starred', 'forked').toArray();
  const lives = new Map((await db.live.toArray()).map((l) => [l.key, l]));
  const todo = records
    .map((r) => ({ r, checked: Date.parse(lives.get(r.key)?.checkedAt ?? '') || 0 }))
    .filter((x) => x.checked < cutoff)
    .sort((a, b) => a.checked - b.checked)
    .slice(0, limit);

  const fetchers = new Map<string, LiveFetcher | null>();
  /** 遇到限流等错误的平台：本轮不再请求 */
  const stopped = new Set<string>();
  let n = 0;
  for (const { r } of todo) {
    const platform = platformOf(r);
    if (stopped.has(platform)) continue;
    if (!fetchers.has(platform)) fetchers.set(platform, await liveFetcher(platform));
    const fetchLive = fetchers.get(platform);
    if (!fetchLive) continue;
    try {
      const info = await fetchLive(r.fullName);
      // API 会跟随改名重定向，返回新名字
      let key = r.key;
      if (info.fullName !== r.fullName) {
        const rec = await getRecord(r.fullName, platform);
        if (rec) key = recordKey((await recordRename(rec, info.fullName)).fullName, platform);
      }
      const prev = lives.get(r.key);
      await upsertLive(key, {
        checkedAt: new Date().toISOString(),
        latestTag: info.latestTag,
        baselineTag: prev?.baselineTag ?? info.latestTag,
        pushedAt: info.pushedAt,
        archived: info.archived,
        stars: info.stars,
        description: info.description,
        language: info.language,
        topics: info.topics,
      });
      n++;
    } catch (e) {
      // 仓库被删除 / 改为私有：记一次检查时间，避免反复请求
      await upsertLive(r.key, { checkedAt: new Date().toISOString() });
      if (!(e instanceof Error && /404|403/.test(e.message))) stopped.add(platform);
    }
  }
  return n;
}

/** 导入其他平台的历史 Star（GitHub 用 importStars） */
export function importPlatformStars(platform: string, onProgress: (p: ImportProgress) => void): Promise<ImportProgress> {
  if (platform === DEFAULT_PLATFORM) return importStars(onProgress);
  return importForgeStars(
    platform,
    {
      enqueue: enqueueRecord,
      upsertLive: (key, repo) =>
        upsertLive(key, {
          pushedAt: repo.pushedAt,
          archived: repo.archived,
          stars: repo.stars,
          description: repo.description,
          language: repo.language,
          topics: repo.topics,
        }),
    },
    onProgress,
  );
}

/** 用户点"知道了"：不再提示这个版本 */
export async function dismissUpdate(fullName: string, platform: string = DEFAULT_PLATFORM): Promise<void> {
  const key = recordKey(fullName, platform);
  const l = await db.live.get(key);
  if (l) await db.live.update(key, { seenTag: l.latestTag });
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 确保定时任务存在（service worker 每次启动调用） */
export async function ensureAlarms(): Promise<void> {
  if (!(await browser.alarms.get(SYNC_ALARM))) await browser.alarms.create(SYNC_ALARM, { periodInMinutes: 5 });
  if (!(await browser.alarms.get(LIVE_ALARM))) await browser.alarms.create(LIVE_ALARM, { delayInMinutes: 1, periodInMinutes: 60 });
  if (!(await browser.alarms.get(UPDATE_ALARM))) await browser.alarms.create(UPDATE_ALARM, { delayInMinutes: 2, periodInMinutes: 12 * 60 });
}

/**
 * 检查插件新版本：读取项目仓库的最新 Release，比当前版本新就记下来（管理页、设置页显示提示）。
 * 仓库还没发布或网络失败时静默忽略。
 */
export async function checkExtUpdate(): Promise<ExtUpdate | null> {
  const current = browser.runtime.getManifest().version;
  const latest = await fetchLatestRelease();
  // 查询失败（离线、限流）：保留上一次的结果，不要把已有的提示清掉
  if (!latest) {
    await kvSet('extUpdateError', '网络不通或 GitHub 接口限流');
    return (await kvGet<ExtUpdate | null>('extUpdate')) ?? null;
  }
  await kvSet('extUpdateError', null);
  const info: ExtUpdate | null =
    compareVersions(latest.tag, current) > 0
      ? { latest: latest.tag.replace(/^v/i, ''), url: latest.url, notes: latest.notes.slice(0, 2000), publishedAt: latest.publishedAt, checkedAt: new Date().toISOString() }
      : null;
  await kvSet('extUpdate', info);
  await kvSet('extUpdateCheckedAt', new Date().toISOString());
  await showUpdateBadge(info);
  return info;
}

/** 工具栏图标上的小红点：有新版本时显示 NEW */
export async function showUpdateBadge(info: ExtUpdate | null | undefined): Promise<void> {
  try {
    await browser.action.setBadgeText({ text: info ? 'NEW' : '' });
    if (info) await browser.action.setBadgeBackgroundColor({ color: '#d1242f' });
    await browser.action.setTitle({ title: info ? `StarDesk 有新版本 v${info.latest}，点击查看` : '打开 StarDesk' });
  } catch {
    /* 某些浏览器不支持 */
  }
}

/**
 * 读取项目最新的 Release。
 * 先走 API（有 GitHub 令牌时带上：匿名每小时只有 60 次，同一出口 IP 的人共用，很容易用完）；
 * API 不可用时退回到网页地址 /releases/latest —— 它会跳转到 /releases/tag/<版本>，不占 API 次数（拿不到更新说明）。
 */
async function fetchLatestRelease(): Promise<{ tag: string; url: string; notes: string; publishedAt: string | null } | null> {
  try {
    const token = await getToken().catch(() => '');
    const res = await fetch(`https://api.github.com/repos/${PROJECT.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      cache: 'no-store',
    });
    if (res.ok) {
      const r = (await res.json()) as { tag_name: string; html_url: string; body?: string; published_at?: string };
      return { tag: r.tag_name, url: r.html_url, notes: r.body ?? '', publishedAt: r.published_at ?? null };
    }
  } catch {
    /* 走网页兜底 */
  }
  try {
    const res = await fetch(`https://github.com/${PROJECT.repo}/releases/latest`, { cache: 'no-store', redirect: 'follow' });
    const m = res.url.match(/\/releases\/tag\/([^/?#]+)/);
    return m ? { tag: decodeURIComponent(m[1]!), url: res.url, notes: '', publishedAt: null } : null;
  } catch {
    return null;
  }
}

/**
 * 改了「平台 → 存储位置」映射后：把这个平台的全部记录重新排进推送队列，下次同步写到新位置。
 * 旧位置里的文件保留不删（避免误删；需要的话可以手动清理）。
 */
export async function requeuePlatform(platform: string): Promise<number> {
  const keys = await db.repos.filter((r) => platformOf(r) === platform).primaryKeys();
  const now = Date.now();
  await db.transaction('rw', db.outbox, async () => {
    for (const k of keys) {
      const key = `repo:${k}`;
      const existing = await db.outbox.where('key').equals(key).first();
      if (existing) await db.outbox.update(existing.id!, { enqueuedAt: now, nextAttemptAt: now, tries: 0 });
      else await db.outbox.add({ key, enqueuedAt: now, tries: 0, nextAttemptAt: now });
    }
  });
  return keys.length;
}
