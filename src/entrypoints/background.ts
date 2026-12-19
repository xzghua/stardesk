import { browser } from 'wxt/browser';
import { allRecords, db, getRecord, getRecordByRepoId, getRecordForPage, kvGet, kvSet, listCategories, listTags, putRecord } from '@/core/db';
import { GitHubClient } from '@/core/github-api';
import type { ForgeHello, Push, Reply, Request, Taxonomy } from '@/core/messages';
import { DEFAULT_PLATFORM, recordKey, type RepoRecord } from '@/core/model';
import { parseStarRequest } from '@/core/paths';
import { applyFork, applyNote, applySnapshot, applyStar, applyUnstar } from '@/core/records';
import { fetchRepoMeta } from '@/core/repo-meta';
import { getConfig, getToken } from '@/core/settings';
import { accountOf, fetchForgeMeta, forgeClientFor } from '@/core/forge-sync';
import { syncForgeScripts } from '@/core/forge-scripts';
import { buildStarsOverview, toStarRow, type StarRowData } from '@/core/stars-overview';
import { buildRows } from '@/core/filters';
import {
  LIVE_ALARM,
  SYNC_ALARM,
  UPDATE_ALARM,
  checkExtUpdate,
  enqueueRecord,
  ensureAlarms,
  errMsg,
  importPlatformStars,
  recordRename,
  refreshLive,
  showUpdateBadge,
  sync,
} from '@/core/sync';
import type { ExtUpdate } from '@/core/project';

interface PendingFork {
  source: string;
  note: string;
  category: string;
  tags: string[];
  at: number;
}
const PENDING_FORK_TTL = 10 * 60_000;

export default defineBackground(() => {
  // ① Star / Unstar：以网络请求结果为准（按钮是乐观更新，不可靠）
  browser.webRequest.onCompleted.addListener(
    (details) => {
      if (details.method !== 'POST' || details.statusCode >= 400) return;
      const req = parseStarRequest(details.url);
      if (!req) return;
      const run = req.action === 'star' ? onStar : onUnstar;
      run(req.fullName, details.tabId).catch((e) => console.error('[gsn]', e));
    },
    { urls: ['https://github.com/*/*/star', 'https://github.com/*/*/unstar'] },
  );

  // ② 消息
  browser.runtime.onMessage.addListener((msg: Request, sender, sendResponse) => {
    handle(msg, sender.tab?.id, sender.tab?.url ?? sender.url).then(
      (data) => sendResponse({ ok: true, data } satisfies Reply<unknown>),
      (e) => sendResponse({ ok: false, error: errMsg(e) } satisfies Reply<unknown>),
    );
    return true; // 异步 sendResponse
  });

  // ③ 定时任务：每 5 分钟同步（含拉取 AI 整理的结果），每小时刷新一批仓库的最新版本
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === SYNC_ALARM) void sync();
    if (alarm.name === LIVE_ALARM) void refreshLive();
    if (alarm.name === UPDATE_ALARM) void checkExtUpdate();
  });
  browser.runtime.onStartup.addListener(() => {
    void sync();
    void checkExtUpdate();
  });
  // 在更新提示里点了「重新加载插件」：重新加载完成后把原来的页面打开
  void browser.storage.local.get('reopenAfterReload').then((o) => {
    const page = o.reopenAfterReload as 'dashboard' | 'options' | undefined;
    if (!page) return;
    void browser.storage.local.remove('reopenAfterReload');
    void browser.tabs.create({ url: browser.runtime.getURL(page === 'options' ? '/options.html' : '/dashboard.html') });
  });
  // 工具栏图标上的「NEW」在浏览器重启后会消失：后台每次启动时按记录恢复
  void kvGet<ExtUpdate | null>('extUpdate').then((u) => showUpdateBadge(u));
  void ensureAlarms();

  // ⑤ 其他平台（Gitee / GitLab / Gitea）的页面脚本：按已配置、已授权的网址动态注册
  void syncForgeScripts();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.accounts) void syncForgeScripts();
  });
  browser.permissions.onAdded.addListener(() => void syncForgeScripts());
  browser.permissions.onRemoved.addListener(() => void syncForgeScripts());

  // ④ 工具栏图标 → 列表页；首次安装 → 设置页
  browser.action.onClicked.addListener(() => void openDashboard());
  // 地址栏输入 gs + 空格 + 关键词，搜索自己的收藏
  browser.omnibox?.onInputEntered.addListener((text) => void openDashboard(text));
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.runtime.openOptionsPage();
  });
});

async function handle(msg: Request, tabId: number | undefined, tabUrl: string | undefined): Promise<unknown> {
  switch (msg.type) {
    case 'GET_RECORD': {
      const platform = msg.platform ?? DEFAULT_PLATFORM;
      const found = await getRecordForPage(msg.fullName, platform);
      if (found || !msg.repoId) return found ?? null;
      // 按名字找不到、但仓库 ID 对得上：Star 之后改过名
      const byId = await getRecordByRepoId(msg.repoId, platform);
      if (!byId) return null;
      const renamed = await recordRename(byId, msg.fullName);
      scheduleSync();
      return renamed;
    }
    case 'GET_RECORDS': {
      const out: Record<string, RepoRecord | null> = {};
      for (const name of msg.fullNames.slice(0, 200)) out[name] = (await getRecordForPage(name)) ?? null;
      return out;
    }
    case 'GET_LIVE': {
      const rec = await getRecordForPage(msg.fullName, msg.platform);
      return rec ? ((await db.live.get(recordKey(rec.fullName, rec.platform))) ?? null) : null;
    }
    case 'LIST_TAXONOMY':
      return { categories: await listCategories(), tags: await listTags() } satisfies Taxonomy;
    case 'SAVE_NOTE': {
      const platform = msg.platform ?? DEFAULT_PLATFORM;
      const prev = await getRecord(msg.fullName, platform);
      const rec = applyNote(prev, msg.fullName, { note: msg.note, category: msg.category, tags: msg.tags }, now(), 'user', platform);
      await commit(rec);
      if (!rec.snapshot) void collectMeta(rec.fullName, tabId, platform);
      return rec;
    }
    case 'PAGE_VIEW':
      return checkPendingFork(msg.fullName, tabId);
    case 'FORK_SUBMITTED': {
      const list = (await pendingForks()).filter((p) => p.source.toLowerCase() !== msg.source.toLowerCase());
      list.push({ source: msg.source, note: msg.note, category: msg.category, tags: msg.tags, at: Date.now() });
      await kvSet('pendingForks', list);
      return null;
    }
    case 'SYNC_NOW':
      return sync();
    case 'VERSION':
      return __BUILD_ID__;
    case 'CHECK_UPDATE':
      return checkExtUpdate();
    case 'REFRESH_LIVE':
      return refreshLive(60);
    case 'SET_STAR': {
      const platform = msg.platform ?? DEFAULT_PLATFORM;
      await setStarRemote(platform, msg.fullName, msg.starred);
      // 这里走的是 API，不会触发页面上的 star 请求监听，所以自己更新记录
      const prev = await getRecord(msg.fullName, platform);
      const rec = msg.starred ? applyStar(prev, msg.fullName, now(), platform) : prev ? applyUnstar(prev, now()) : null;
      if (rec) await commit(rec);
      return rec;
    }
    case 'FORGE_HELLO':
      return forgeHello(tabUrl);
    case 'PAGE_STAR': {
      // 只接受已配置平台的页面发来的消息
      const hello = await forgeHello(tabUrl);
      if (!hello || hello.platform !== msg.platform) return null;
      const prev = await getRecord(msg.fullName, msg.platform);
      if (msg.starred) {
        const rec = applyStar(prev, msg.fullName, now(), msg.platform);
        await commit(rec);
        if (!rec.snapshot) void collectMeta(rec.fullName, tabId, msg.platform);
        return rec;
      }
      if (!prev) return null;
      const rec = applyUnstar(prev, now());
      await commit(rec);
      return rec;
    }
    case 'SAVE_FORK_NOTE': {
      const prev = await getRecord(msg.source);
      // 还没关联这个 fork：先记一次 fork（状态、动作），再写入用户填的笔记
      const linked = prev?.forkFullName?.toLowerCase() === msg.fork.toLowerCase() ? prev : applyFork(prev, msg.source, msg.fork, {}, now());
      const rec = applyNote(linked, msg.source, { note: msg.note, category: msg.category, tags: msg.tags }, now());
      await commit(rec);
      if (!rec.snapshot) void collectMeta(rec.fullName, tabId);
      return rec;
    }
    case 'IMPORT_STARS':
      return importPlatformStars(msg.platform, () => {});
    case 'OPEN_DASHBOARD':
      return openDashboard(msg.query);
    case 'GET_STARS_OVERVIEW': {
      const [records, lives] = await Promise.all([allRecords(), db.live.toArray()]);
      return buildStarsOverview(records, lives);
    }
    case 'GET_ROWS': {
      const out: Record<string, StarRowData | null> = {};
      for (const name of msg.fullNames.slice(0, 200)) {
        const rec = await getRecordForPage(name);
        const live = rec ? await db.live.get(recordKey(rec.fullName, rec.platform)) : undefined;
        out[name] = rec ? toStarRow(buildRows([rec], live ? [live] : [])[0]!) : null;
      }
      return out;
    }
  }
}

async function onStar(fullName: string, tabId: number): Promise<void> {
  const rec = applyStar(await getRecord(fullName), fullName, now());
  await commit(rec);
  await notify(tabId, { type: 'STARRED', record: rec });
  if (!rec.snapshot) await collectMeta(fullName, tabId);
}

async function onUnstar(fullName: string, tabId: number): Promise<void> {
  const prev = await getRecord(fullName);
  if (!prev) return; // 没记录过的项目，取消 Star 不需要处理
  const rec = applyUnstar(prev, now());
  await commit(rec);
  await notify(tabId, { type: 'RECORD_UPDATED', record: rec });
}

/** 异步采集元数据（Star 时间点的版本等），完成后通知页面刷新 */
async function collectMeta(fullName: string, tabId: number | undefined, platform: string = DEFAULT_PLATFORM): Promise<void> {
  try {
    let meta;
    if (platform === DEFAULT_PLATFORM) meta = await fetchRepoMeta(new GitHubClient(await getToken()), fullName);
    else {
      const client = await forgeClientFor(platform);
      if (!client) return;
      meta = await fetchForgeMeta(client, fullName);
    }
    const latest = await getRecord(fullName, platform);
    if (!latest) return;
    const rec = applySnapshot(latest, meta, now());
    await putRecord(rec, fullName);
    await enqueueRecord(rec.fullName, platform);
    void sync();
    if (tabId !== undefined) await notify(tabId, { type: 'RECORD_UPDATED', record: rec });
  } catch (e) {
    console.warn('[gsn] 采集元数据失败', fullName, e);
  }
}

/** Fork 完成后会跳转到新仓库页：确认 parent 是源仓库，再写入记录 */
async function checkPendingFork(fullName: string, tabId: number | undefined): Promise<RepoRecord | null> {
  const list = await pendingForks();
  if (!list.length) return null;
  const others = list.filter((p) => p.source.toLowerCase() !== fullName.toLowerCase());
  if (!others.length) return null;
  try {
    const repo = await new GitHubClient(await getToken()).getRepo(fullName);
    const parent = repo.parent?.full_name.toLowerCase();
    const hit = parent && others.find((p) => p.source.toLowerCase() === parent);
    if (!repo.fork || !hit) return null;
    const rec = applyFork(
      await getRecord(hit.source),
      hit.source,
      repo.full_name,
      { note: hit.note, category: hit.category, tags: hit.tags ?? [] },
      now(),
    );
    await commit(rec);
    await kvSet('pendingForks', list.filter((p) => p !== hit));
    if (!rec.snapshot) void collectMeta(hit.source, tabId);
    return rec;
  } catch {
    return null;
  }
}

async function pendingForks(): Promise<PendingFork[]> {
  const list = (await kvGet<PendingFork[]>('pendingForks')) ?? [];
  return list.filter((p) => Date.now() - p.at < PENDING_FORK_TTL);
}

let syncTimer: ReturnType<typeof setTimeout> | undefined;

async function commit(rec: RepoRecord): Promise<void> {
  await putRecord(rec);
  await enqueueRecord(rec.fullName, rec.platform);
  scheduleSync();
}

/** 合并短时间内的多次修改为一次提交 */
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void sync(), 3000);
}

async function notify(tabId: number, msg: Push): Promise<void> {
  if (tabId < 0) return;
  await browser.tabs.sendMessage(tabId, msg).catch(() => {});
}

async function openDashboard(query?: string): Promise<void> {
  const base = browser.runtime.getURL('/dashboard.html');
  const url = query ? `${base}#q=${encodeURIComponent(query)}` : base;
  const [tab] = await browser.tabs.query({ url: `${base}*` });
  if (tab?.id !== undefined) await browser.tabs.update(tab.id, { active: true, ...(query ? { url } : {}) });
  else await browser.tabs.create({ url });
}

const now = () => new Date().toISOString();

/** 页面网址对应的已配置平台（GitHub 以外） */
async function forgeHello(url: string | undefined): Promise<ForgeHello | null> {
  if (!url) return null;
  let origin: string;
  try {
    origin = new URL(url).origin;
  } catch {
    return null;
  }
  const acc = (await getConfig()).accounts.find((a) => a.kind !== 'github' && safeOrigin(a.web) === origin);
  return acc ? { platform: acc.id, kind: acc.kind as ForgeHello['kind'], label: acc.label } : null;
}

const safeOrigin = (u: string) => {
  try {
    return new URL(u).origin;
  } catch {
    return '';
  }
};

/** 通过 API 修改 Star 状态 */
async function setStarRemote(platform: string, fullName: string, starred: boolean): Promise<void> {
  if (platform === DEFAULT_PLATFORM) {
    const token = await getToken();
    if (!token) throw new Error('请先在设置页配置令牌');
    try {
      await new GitHubClient(token).setStarred(fullName, starred);
    } catch (e) {
      const m = errMsg(e);
      throw new Error(
        /403|404|Resource not accessible/i.test(m)
          ? '令牌没有修改 Star 的权限：请在 GitHub 令牌设置里把 Account permissions → Starring 设为 Read and write'
          : m,
      );
    }
    return;
  }
  const acc = await accountOf(platform);
  const client = await forgeClientFor(platform);
  if (!acc?.token || !client) throw new Error(`请先在设置页配置 ${acc?.label ?? platform} 的令牌`);
  await client.setStarred(fullName, starred);
}
