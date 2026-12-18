/**
 * 由记录 + 本地缓存的仓库最新状态，推导"有新版本""健康度"等提示。纯函数。
 */
import type { RepoLive, RepoRecord } from './model';

export interface LiveState extends RepoLive {
  baselineTag: string | null;
  seenTag: string | null;
}

export interface UpdateInfo {
  /** Star 时（或导入时）的版本 */
  from: string;
  to: string;
}

/** 有新版本：最新 release 与 Star 时的版本不同，且用户没点过"知道了" */
export function updateInfo(rec: RepoRecord, live: LiveState | undefined): UpdateInfo | null {
  if (!live?.latestTag) return null;
  const from = rec.snapshot?.version.tag ?? live.baselineTag;
  if (!from || from === live.latestTag || live.latestTag === live.seenTag) return null;
  return { from, to: live.latestTag };
}

export type Health = 'archived' | 'stale' | null;

const STALE_MS = 365 * 24 * 3600_000;

/** 已归档 / 一年以上没有提交 */
export function healthOf(live: LiveState | undefined, now = Date.now()): Health {
  if (!live) return null;
  if (live.archived) return 'archived';
  const pushed = live.pushedAt ? Date.parse(live.pushedAt) : NaN;
  if (!Number.isNaN(pushed) && now - pushed > STALE_MS) return 'stale';
  return null;
}

export const HEALTH_LABEL: Record<Exclude<Health, null>, string> = {
  archived: '已归档',
  stale: '一年未更新',
};
