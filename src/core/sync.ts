/**
 * 本地优先的同步（插件后台使用）：
 *
 *   拉取：远端 head 变化 → 只拉变化的记录（首次整包）→ 按 updatedAt 合并进本地
 *   推送：outbox 中待推送的记录 + 重新生成的 README → 一次提交
 *   冲突：推送时远端又有新提交 → 重新拉取合并后重试
 *
 * MCP 服务（AI 整理）写入的内容，也通过这里的"拉取"进入插件。
 */
import { browser } from 'wxt/browser';
import { allRecords, db, getRecord, getRecordByRepoId, kvGet, kvSet, putRecord, type LiveRow } from './db';
import { GitHubClient } from './github-api';
import { recordKey, type RepoRecord, type RepoSnapshot, type Settings } from './model';
import { repoFilePath } from './paths';
import { buildReadme } from './readme';
import { applyImportedStar, applyRename, applyUnstar, mergeRecords, serializeRecord } from './records';
import {
  ConflictError,
  commitFiles,
  ensureHead,
  readAllRecords,
  readChangedRecords,
  resolveBranch,
  type StoreRef,
} from './remote-store';
import { getSettings, getToken } from './settings';
import { PROJECT, compareVersions, type ExtUpdate } from './project';

export const SYNC_ALARM = 'gsn-sync';
export const LIVE_ALARM = 'gsn-live';
export const UPDATE_ALARM = 'gsn-update';
const MAX_BACKOFF_MIN = 60;

const outboxKey = (fullName: string) => `repo:${recordKey(fullName)}`;

export async function enqueueRecord(fullName: string): Promise<void> {
  const key = outboxKey(fullName);
  const now = Date.now();
  await db.transaction('rw', db.outbox, async () => {
    const existing = await db.outbox.where('key').equals(key).first();
    if (existing) await db.outbox.update(existing.id!, { enqueuedAt: now, nextAttemptAt: Math.min(existing.nextAttemptAt, now) });
    else await db.outbox.add({ key, enqueuedAt: now, tries: 0, nextAttemptAt: now });
  });
}

/** 仓库改名后，私密仓库里旧文件需要删除（下次同步时一并提交） */
async function markDeleted(oldFullName: string): Promise<void> {
  const list = (await kvGet<string[]>('pendingDeletes')) ?? [];
  const path = repoFilePath(oldFullName);
  if (!list.includes(path)) await kvSet('pendingDeletes', [...list, path]);
}

/**
 * 记录仓库改名：本地换成新名字（旧名字记入 formerNames），并安排删除私密仓库里的旧文件。
 * 返回改名后的记录；名字没变返回原记录。
 */
export async function recordRename(rec: RepoRecord, newFullName: string): Promise<RepoRecord> {
  if (rec.fullName === newFullName) return rec;
  const next = applyRename(rec, newFullName, new Date().toISOString());
  await putRecord(next, rec.fullName);
  if (rec.fullName.toLowerCase() !== newFullName.toLowerCase()) {
    await markDeleted(rec.fullName);
    const live = await db.live.get(recordKey(rec.fullName));
    if (live) {
      await db.live.delete(live.key);
      await db.live.put({ ...live, key: recordKey(newFullName) });
    }
  }
  await enqueueRecord(next.fullName);
  return next;
}

export async function pendingCount(): Promise<number> {
  return db.outbox.count();
}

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

async function storeRef(client: GitHubClient, s: Settings): Promise<StoreRef> {
  const cacheKey = `branch:${s.storeOwner}/${s.storeRepo}`;
  let branch = await kvGet<string>(cacheKey);
  if (!branch) {
    branch = await resolveBranch(client, s.storeOwner, s.storeRepo);
    await kvSet(cacheKey, branch);
  }
  return { owner: s.storeOwner, repo: s.storeRepo, branch };
}

async function doSync(): Promise<SyncResult> {
  const s = await getSettings();
  if (!s) return { pushed: 0, pulled: 0, skipped: '尚未配置令牌和私密仓库' };
  const client = new GitHubClient(s.token);
  const result: SyncResult = { pushed: 0, pulled: 0 };
  const due = await db.outbox.where('nextAttemptAt').belowOrEqual(Date.now()).toArray();

  try {
    const ref = await storeRef(client, s);
    for (let attempt = 0; attempt < 3; attempt++) {
      const head = await ensureHead(client, ref);
      result.pulled += await pullInto(client, ref, head);

      const items = await db.outbox.where('nextAttemptAt').belowOrEqual(Date.now()).toArray();
      const deletions = (await kvGet<string[]>('pendingDeletes')) ?? [];
      if (!items.length && !deletions.length) break;

      const records: RepoRecord[] = [];
      for (const item of items) {
        const rec = await getRecordByKey(item.key.slice('repo:'.length));
        if (rec) records.push(rec);
      }
      const files = records.map((r) => ({ path: repoFilePath(r.fullName), content: serializeRecord(r) }));
      files.push({ path: 'README.md', content: buildReadme(await allRecords(), new Date().toISOString()) });
      const message = records.length === 1 ? `update: ${records[0]!.fullName}` : `update: ${records.length} 个项目`;

      try {
        const live = new Set(files.map((f) => f.path));
        // 只删除远端确实存在的旧文件（删不存在的路径会让整个提交失败）
        const toDelete: string[] = [];
        for (const p of deletions) {
          if (!live.has(p) && (await client.getRawFile(ref.owner, ref.repo, p, head)) !== null) toDelete.push(p);
        }
        const commit = await commitFiles(client, ref, head, files, message, toDelete);
        await kvSet(lastHeadKey(ref), commit);
        await kvSet('pendingDeletes', ((await kvGet<string[]>('pendingDeletes')) ?? []).filter((p) => !deletions.includes(p)));
        result.pushed += records.length;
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
    await kvSet('lastSyncAt', new Date().toISOString());
    await kvSet('lastSyncError', null);
  } catch (e) {
    result.error = errMsg(e);
    await kvSet('lastSyncError', result.error);
    for (const item of due) {
      const tries = item.tries + 1;
      await db.outbox.update(item.id!, {
        tries,
        nextAttemptAt: Date.now() + Math.min(2 ** (tries - 1), MAX_BACKOFF_MIN) * 60_000,
        lastError: result.error,
      });
    }
  }
  return result;
}

const lastHeadKey = (ref: StoreRef) => `head:${ref.owner}/${ref.repo}`;

async function getRecordByKey(key: string): Promise<RepoRecord | undefined> {
  const r = await db.repos.get(key);
  return r ? getRecord(r.fullName) : undefined;
}

/** 把远端 head 相对上次同步的变化合并进本地；返回更新的条数 */
async function pullInto(client: GitHubClient, ref: StoreRef, head: string): Promise<number> {
  const last = await kvGet<string>(lastHeadKey(ref));
  if (last === head) return 0;
  const remote = (last ? await readChangedRecords(client, ref, last, head) : null) ?? (await readAllRecords(client, ref, head));
  let updated = 0;
  for (const r of remote) {
    // 别的设备 / AI 记录了改名：删掉本地旧名字下的记录，合并到新名字
    for (const old of r.formerNames) {
      const stale = await getRecord(old);
      if (stale && recordKey(old) !== recordKey(r.fullName)) {
        await db.repos.delete(recordKey(old));
        if (!(await getRecord(r.fullName))) await putRecord(mergeRecords(applyRename(stale, r.fullName, stale.updatedAt), r));
      }
    }
    const local = await getRecord(r.fullName);
    const merged = local ? mergeRecords(local, r) : r;
    if (!local || serializeRecord(merged) !== serializeRecord(local)) {
      await putRecord(merged);
      updated++;
    }
    // 本地比远端新（比如离线时改过）：确保会被推上去
    if (local && serializeRecord(merged) !== serializeRecord(r)) await enqueueRecord(merged.fullName);
  }
  await kvSet(lastHeadKey(ref), head);
  return updated;
}

/** 强制整包重新拉取（设置页"从私密仓库导入"） */
export async function importFromRemote(): Promise<SyncResult> {
  const s = await getSettings();
  if (!s) throw new Error('请先配置令牌和私密仓库');
  const client = new GitHubClient(s.token);
  const ref = await storeRef(client, s);
  await kvSet(lastHeadKey(ref), null);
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
      seen.add(recordKey(repo.full_name));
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
  const stale = await db.repos.where('status').equals('starred').filter((r) => !seen.has(r.key)).toArray();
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

/**
 * 刷新一批仓库的最新 release、最近提交时间、是否归档（每次最多 limit 个，最久未检查的优先）。
 * 由后台 alarm 每小时调用，避免一次性打满 API 配额。
 */
export async function refreshLive(limit = 30): Promise<number> {
  const client = new GitHubClient(await getToken());
  const cutoff = Date.now() - LIVE_TTL_MS;
  const records = await db.repos.where('status').anyOf('starred', 'forked').toArray();
  const lives = new Map((await db.live.toArray()).map((l) => [l.key, l]));
  const todo = records
    .map((r) => ({ r, checked: Date.parse(lives.get(r.key)?.checkedAt ?? '') || 0 }))
    .filter((x) => x.checked < cutoff)
    .sort((a, b) => a.checked - b.checked)
    .slice(0, limit);

  let n = 0;
  for (const { r } of todo) {
    try {
      const repo = await client.getRepo(r.fullName);
      // GitHub API 会自动跟随改名重定向，返回新名字
      let key = r.key;
      if (repo.full_name !== r.fullName) {
        const rec = await getRecord(r.fullName);
        if (rec) key = recordKey((await recordRename(rec, repo.full_name)).fullName);
      }
      const release = await client.getLatestRelease(repo.full_name).catch(() => null);
      const prev = lives.get(r.key);
      const latestTag = release?.tag_name ?? null;
      await upsertLive(key, {
        checkedAt: new Date().toISOString(),
        latestTag,
        baselineTag: prev?.baselineTag ?? latestTag,
        pushedAt: repo.pushed_at,
        archived: repo.archived,
        stars: repo.stargazers_count,
        description: repo.description,
        language: repo.language,
        topics: repo.topics ?? [],
      });
      n++;
    } catch (e) {
      // 仓库被删除 / 改为私有：记一次检查时间，避免反复请求
      await upsertLive(r.key, { checkedAt: new Date().toISOString() });
      if (!(e instanceof Error && /404|403/.test(e.message))) break; // 限流等错误：本轮停止
    }
  }
  return n;
}

/** 用户点"知道了"：不再提示这个版本 */
export async function dismissUpdate(fullName: string): Promise<void> {
  const key = recordKey(fullName);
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
  try {
    const res = await fetch(`https://api.github.com/repos/${PROJECT.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (!res.ok) {
      await kvSet('extUpdate', null);
      return null;
    }
    const r = (await res.json()) as { tag_name: string; html_url: string; body?: string; published_at?: string };
    const info: ExtUpdate | null =
      compareVersions(r.tag_name, current) > 0
        ? { latest: r.tag_name.replace(/^v/i, ''), url: r.html_url, notes: (r.body ?? '').slice(0, 2000), publishedAt: r.published_at ?? null, checkedAt: new Date().toISOString() }
        : null;
    await kvSet('extUpdate', info);
    await kvSet('extUpdateCheckedAt', new Date().toISOString());
    return info;
  } catch {
    return null;
  }
}
