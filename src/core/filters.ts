/**
 * 管理页的筛选、排序、分面统计。纯函数，便于测试。
 */
import { healthOf, updateInfo, type Health, type LiveState, type UpdateInfo } from './insights';
import { DEFAULT_PLATFORM, UNCATEGORIZED, platformLabel, recordKey, type RepoRecord, type RepoStatus } from './model';
import { lastActionAt, needsNote, needsReview } from './records';

export type View = 'all' | 'needs_note' | 'needs_review' | 'updates' | 'stale' | 'archived' | 'renamed';
export type SortKey = 'starred' | 'name' | 'stars' | 'pushed' | 'updated';
export type StatusFilter = 'active' | 'all' | RepoStatus;

export interface Filter {
  view: View;
  /** 分类：精确匹配或其子分类；UNCATEGORIZED 表示未分类 */
  category: string;
  tag: string;
  language: string;
  /** 平台 ID（'github'、'gitee'、'gitlab@git.company.com'…）；空 = 全部 */
  platform?: string;
  status: StatusFilter;
  q: string;
  sort: SortKey;
}

export const DEFAULT_FILTER: Filter = {
  view: 'all',
  category: '',
  tag: '',
  language: '',
  platform: '',
  status: 'active',
  q: '',
  sort: 'starred',
};

export interface Row {
  rec: RepoRecord;
  live?: LiveState;
  update: UpdateInfo | null;
  health: Health;
  language: string | null;
  stars: number;
  starredAt: string;
}

export function buildRows(records: RepoRecord[], lives: LiveState[], now = Date.now()): Row[] {
  const byKey = new Map(lives.map((l) => [l.key, l]));
  return records.map((rec) => {
    const live = byKey.get(recordKey(rec.fullName, rec.platform));
    return {
      rec,
      live,
      update: updateInfo(rec, live),
      health: healthOf(live, now),
      language: live?.language ?? rec.snapshot?.language ?? null,
      stars: live?.stars || rec.snapshot?.stars || 0,
      starredAt: lastActionAt(rec, 'star') ?? lastActionAt(rec, 'fork') ?? rec.createdAt,
    };
  });
}

function matchStatus(rec: RepoRecord, s: StatusFilter): boolean {
  if (s === 'all') return true;
  if (s === 'active') return rec.status !== 'unstarred';
  return rec.status === s;
}

function matchView(r: Row, v: View): boolean {
  switch (v) {
    case 'all':
      return true;
    case 'needs_note':
      return needsNote(r.rec);
    case 'needs_review':
      return needsReview(r.rec);
    case 'updates':
      return !!r.update;
    case 'stale':
      return r.health === 'stale';
    case 'archived':
      return r.health === 'archived';
    case 'renamed':
      return r.rec.formerNames.length > 0;
  }
}

export function matchCategory(cat: string, want: string): boolean {
  if (!want) return true;
  if (want === UNCATEGORIZED) return !cat;
  return cat === want || cat.startsWith(`${want}/`);
}

function haystack(r: Row): string {
  const s = r.rec.snapshot;
  return [r.rec.fullName, r.rec.platform && r.rec.platform !== DEFAULT_PLATFORM ? platformLabel(r.rec.platform) : '', ...r.rec.formerNames, r.rec.note, r.rec.category, ...r.rec.tags, s?.description ?? r.live?.description ?? '', ...(s?.topics ?? []), r.language ?? '']
    .join('\n')
    .toLowerCase();
}

/** 关键词：空格分隔多个词，全部命中（AND） */
export function matchQuery(r: Row, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const h = haystack(r);
  return words.every((w) => h.includes(w.replace(/^#/, '')));
}

const SORTERS: Record<SortKey, (a: Row, b: Row) => number> = {
  starred: (a, b) => b.starredAt.localeCompare(a.starredAt),
  name: (a, b) => a.rec.fullName.localeCompare(b.rec.fullName),
  stars: (a, b) => b.stars - a.stars,
  pushed: (a, b) => (b.live?.pushedAt ?? '').localeCompare(a.live?.pushedAt ?? ''),
  updated: (a, b) => b.rec.updatedAt.localeCompare(a.rec.updatedAt),
};

export function applyFilter(rows: Row[], f: Filter): Row[] {
  return rows
    .filter(
      (r) =>
        matchStatus(r.rec, f.status) &&
        matchView(r, f.view) &&
        matchCategory(r.rec.category, f.category) &&
        (!f.tag || r.rec.tags.some((t) => t.toLowerCase() === f.tag.toLowerCase())) &&
        (!f.language || r.language === f.language) &&
        (!f.platform || (r.rec.platform ?? DEFAULT_PLATFORM) === f.platform) &&
        matchQuery(r, f.q),
    )
    .sort(SORTERS[f.sort]);
}

export interface Facets {
  total: number;
  views: Record<View, number>;
  /** 分类树（含父级汇总），按路径排序 */
  categories: { path: string; depth: number; count: number }[];
  tags: [string, number][];
  languages: [string, number][];
  /** 各平台条数（只有一个平台时界面上不显示平台筛选） */
  platforms: [string, number][];
}

/** 侧栏统计：只统计当前状态（默认排除已取消 Star）下的条目 */
export function facets(rows: Row[], status: StatusFilter): Facets {
  const base = rows.filter((r) => matchStatus(r.rec, status));
  const views: Record<View, number> = { all: base.length, needs_note: 0, needs_review: 0, updates: 0, stale: 0, archived: 0, renamed: 0 };
  const cats = new Map<string, number>();
  const tags = new Map<string, number>();
  const langs = new Map<string, number>();
  const platforms = new Map<string, number>();
  let uncategorized = 0;

  for (const r of base) {
    for (const v of ['needs_note', 'needs_review', 'updates', 'stale', 'archived', 'renamed'] as const) if (matchView(r, v)) views[v]++;
    if (r.rec.category) {
      const parts = r.rec.category.split('/');
      for (let i = 1; i <= parts.length; i++) {
        const p = parts.slice(0, i).join('/');
        cats.set(p, (cats.get(p) ?? 0) + 1);
      }
    } else uncategorized++;
    for (const t of r.rec.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
    if (r.language) langs.set(r.language, (langs.get(r.language) ?? 0) + 1);
    const p = r.rec.platform ?? DEFAULT_PLATFORM;
    platforms.set(p, (platforms.get(p) ?? 0) + 1);
  }

  const categories = [...cats.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'))
    .map(([path, count]) => ({ path, depth: path.split('/').length - 1, count }));
  if (uncategorized) categories.push({ path: UNCATEGORIZED, depth: 0, count: uncategorized });

  const byCount = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { total: base.length, views, categories, tags: byCount(tags), languages: byCount(langs), platforms: byCount(platforms) };
}

/** 筛选条件的简短描述，用于"保存为智能分类"的默认名称 */
export function describeFilter(f: Filter): string {
  const parts: string[] = [];
  const viewName: Record<View, string> = {
    all: '',
    needs_note: '待补充',
    needs_review: 'AI 待确认',
    updates: '有新版本',
    stale: '一年未更新',
    archived: '已归档',
    renamed: '改过名',
  };
  if (viewName[f.view]) parts.push(viewName[f.view]);
  if (f.category) parts.push(f.category);
  if (f.tag) parts.push(`#${f.tag}`);
  if (f.language) parts.push(f.language);
  if (f.platform) parts.push(platformLabel(f.platform));
  if (f.q) parts.push(`"${f.q}"`);
  return parts.join(' · ') || '全部';
}
