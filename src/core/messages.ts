import { browser } from 'wxt/browser';
import type { RepoRecord } from './model';

/** content / 扩展页面 → background */
export type Request =
  | { type: 'GET_RECORD'; fullName: string; repoId?: number; platform?: string }
  | { type: 'GET_RECORDS'; fullNames: string[] }
  | { type: 'GET_LIVE'; fullName: string; platform?: string }
  | { type: 'SAVE_NOTE'; fullName: string; note: string; category: string; tags: string[]; platform?: string }
  | { type: 'LIST_TAXONOMY' }
  | { type: 'PAGE_VIEW'; fullName: string }
  | { type: 'FORK_SUBMITTED'; source: string; note: string; category: string; tags: string[] }
  | { type: 'SYNC_NOW' }
  | { type: 'VERSION' }
  | { type: 'CHECK_UPDATE' }
  | { type: 'REFRESH_LIVE' }
  | { type: 'OPEN_DASHBOARD'; query?: string }
  | { type: 'SET_STAR'; fullName: string; starred: boolean; platform?: string }
  /** 其他平台的页面：这个网址对应哪个已配置的平台 → ForgeHello | null */
  | { type: 'FORGE_HELLO' }
  /** 其他平台的页面：Star 状态变了（页面上看到服务器确认后的按钮状态） → RepoRecord | null */
  | { type: 'PAGE_STAR'; platform: string; fullName: string; starred: boolean }
  /** Fork 管理页：给 fork 写笔记（笔记记在上游仓库的记录上，并关联这个 fork） */
  | { type: 'SAVE_FORK_NOTE'; source: string; fork: string; note: string; category: string; tags: string[] }
  /** 导入某个平台的历史 Star（GitHub 走设置页原来的流程） */
  | { type: 'IMPORT_STARS'; platform: string }
  /** stars 列表页：整个收藏的统计 → StarsOverview */
  | { type: 'GET_STARS_OVERVIEW' }
  /** stars 列表页：记录 + 新版本 / 健康度 → Record<fullName, StarRowData | null> */
  | { type: 'GET_ROWS'; fullNames: string[] };

/** background → content（tabs.sendMessage） */
export type Push =
  | { type: 'STARRED'; record: RepoRecord }
  | { type: 'RECORD_UPDATED'; record: RepoRecord };

export interface ForgeHello {
  platform: string;
  kind: 'gitee' | 'gitlab' | 'gitea';
  label: string;
}

export interface Taxonomy {
  categories: string[];
  tags: string[];
}

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export async function send<T>(msg: Request): Promise<T> {
  const res = (await browser.runtime.sendMessage(msg)) as Reply<T> | undefined;
  if (!res) throw new Error('后台无响应');
  if (!res.ok) throw new Error(res.error);
  return res.data;
}
