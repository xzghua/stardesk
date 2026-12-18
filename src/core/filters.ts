/**
 * 管理页的筛选、排序、分面统计。纯函数，便于测试。
 */
import { groupOf, type ForkGroup, type ForkInfo } from './forks';
import { healthOf, updateInfo, type Health, type LiveState, type UpdateInfo } from './insights';
import { DEFAULT_PLATFORM, UNCATEGORIZED, platformLabel, recordKey, type RepoRecord, type RepoStatus } from './model';
import { lastActionAt, needsNote, needsReview } from './records';

export type StarView = 'all' | 'needs_note' | 'needs_review' | 'updates' | 'stale' | 'archived' | 'renamed';
/** Fork 模式下的视图 = Fork 分组 */
export type View = StarView | ForkGroup;
export const STAR_VIEWS: StarView[] = ['needs_note', 'needs_review', 'updates', 'stale', 'archived', 'renamed'];
export const FORK_VIEWS: ForkGroup[] = ['changed', 'behind', 'untouched', 'upstream_archived', 'unknown'];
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
  /** Fork 模式：这一行对应的 fork 和上游的对比结果 */
  fork?: ForkInfo;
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

/**
 * Fork 模式的行：每个 fork 一行。笔记取「关联了这个 fork 的记录」或「上游仓库的记录」，
 * 都没有时临时生成一条（不写入数据库，写笔记时才保存）。
 */
export function buildForkRows(forks: ForkInfo[], records: RepoRecord[], lives: LiveState[], now = Date.now()): Row[] {
  const byFork = new Map<string, RepoRecord>();
  const byName = new Map<string, RepoRecord>();
  for (const r of records) {
    if ((r.platform ?? DEFAULT_PLATFORM) !== DEFAULT_PLATFORM) continue;
    if (r.forkFullName) byFork.set(r.forkFullName.toLowerCase(), r);
    byName.set(r.fullName.toLowerCase(), r);
  }
  return forks.map((f) => {
    const upstream = f.parent?.fullName ?? f.fullName;
    const found = byFork.get(f.fullName.toLowerCase()) ?? byName.get(upstream.toLowerCase());
    const rec: RepoRecord = found ?? {
      schema: 1,
      platform: DEFAULT_PLATFORM,
      repoId: null,
      fullName: upstream,
      status: 'forked',
      note: '',
      category: '',
      tags: [],
      noteBy: 'user',
      actions: [],
      forkFullName: f.fullName,
      formerNames: [],
      snapshot: f.parent
        ? {
            capturedAt: new Date(now).toISOString(),
            description: f.parent.description,
            language: null,
            topics: [],
            stars: f.parent.stars,
            license: null,
            defaultBranch: f.parent.branch,
            archived: f.parent.archived,
            version: { tag: null, sha: null },
          }
        : null,
      createdAt: f.pushedAt ?? new Date(now).toISOString(),
      updatedAt: f.pushedAt ?? new Date(now).toISOString(),
    };
    const row = buildRows([rec], lives, now)[0]!;
    return { ...row, fork: f, starredAt: lastActionAt(rec, 'fork') ?? f.pushedAt ?? row.starredAt };
  });
}

function matchStatus(rec: RepoRecord, s: StatusFilter): boolean {
  if (s === 'all') return true;
  if (s === 'active') return rec.status !== 'unstarred';
  return rec.status === s;
}

function matchView(r: Row, v: View): boolean {
  if (r.fork) return v === 'all' || groupOf(r.fork) === v;
  switch (v) {
    case 'changed':
    case 'behind':
    case 'untouched':
    case 'upstream_archived':
    case 'unknown':
      return false;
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
export function facets(rows: Row[], status: StatusFilter, kind: 'stars' | 'forks' = 'stars'): Facets {
  const base = kind === 'forks' ? rows : rows.filter((r) => matchStatus(r.rec, status));
  const viewIds: View[] = kind === 'forks' ? FORK_VIEWS : STAR_VIEWS;
  const views = Object.fromEntries([...STAR_VIEWS, ...FORK_VIEWS].map((v) => [v, 0])) as Record<View, number>;
  views.all = base.length;
  const cats = new Map<string, number>();
  const tags = new Map<string, number>();
  const langs = new Map<string, number>();
  const platforms = new Map<string, number>();
  let uncategorized = 0;

  for (const r of base) {
    for (const v of viewIds) if (matchView(r, v)) views[v]++;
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
    changed: '有自己的改动',
    behind: '落后上游',
    untouched: '从未修改',
    upstream_archived: '上游已归档',
    unknown: '无法对比',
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
