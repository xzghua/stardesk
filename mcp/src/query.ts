/**
 * 搜索、筛选、统计。纯函数，不访问网络，便于单元测试。
 */
import { fmtVersion } from '../../src/core/format';
import { DEFAULT_PLATFORM, UNCATEGORIZED, parseQualifiedName, qualifiedName, type RepoRecord, type RepoStatus } from '../../src/core/model';
import { lastActionAt, needsNote, needsReview, normalizeCategory } from '../../src/core/records';

export type StatusFilter = RepoStatus | 'all';

export interface SearchFilters {
  /** 空格分隔的多个词，全部命中才算匹配（AND），不区分大小写 */
  query?: string;
  /** 分类：精确匹配或前缀匹配（"AI" 同时匹配 "AI/评测"）；"未分类" 匹配没有分类的项目 */
  category?: string;
  tag?: string;
  language?: string;
  /** 默认排除已取消 Star 的项目 */
  status?: StatusFilter;
  /** true：只要还没写描述的；false：只要已写描述的 */
  needsNote?: boolean;
  limit?: number;
}

export const DEFAULT_LIMIT = 30;
export const MAX_LIMIT = 200;

/** 返回给 AI 的精简条目（字段名用 snake_case，节省 token 且直观） */
export interface CompactItem {
  full_name: string;
  note: string;
  category: string;
  tags: string[];
  language: string | null;
  description: string | null;
  /** 最近一次 Star 的时间 */
  starred_at: string | null;
  /** Star 时的版本：release tag 或 commit 短 sha */
  version: string | null;
  note_by: RepoRecord['noteBy'];
  status: RepoStatus;
  /** 仓库改名前的名字（仅非空时出现） */
  former_names?: string[];
}

export interface SearchResult {
  total_matched: number;
  returned: number;
  items: CompactItem[];
}

const lower = (s: string | null | undefined) => (s ?? '').toLowerCase();

/** 参与全文匹配的文本：项目名（含改名前的旧名）、描述、分类、标签、仓库简介、topics */
export function searchText(rec: RepoRecord): string {
  return [
    qualifiedName(rec),
    (rec.formerNames ?? []).join(' '),
    rec.note,
    rec.category,
    rec.tags.join(' '),
    rec.snapshot?.description ?? '',
    (rec.snapshot?.topics ?? []).join(' '),
  ]
    .join('\n')
    .toLowerCase();
}

export function matchesQuery(rec: RepoRecord, query: string | undefined): boolean {
  const words = lower(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = searchText(rec);
  return words.every((w) => text.includes(w));
}

export function matchesCategory(rec: RepoRecord, category: string | undefined): boolean {
  if (category === undefined) return true;
  const want = normalizeCategory(category).toLowerCase();
  if (!want) return true;
  if (want === UNCATEGORIZED.toLowerCase()) return !rec.category;
  const have = rec.category.toLowerCase();
  return have === want || have.startsWith(`${want}/`);
}

export function matchesFilters(rec: RepoRecord, f: SearchFilters): boolean {
  const status = f.status ?? null;
  if (status === null) {
    if (rec.status === 'unstarred') return false;
  } else if (status !== 'all' && rec.status !== status) return false;

  if (f.needsNote !== undefined && needsNote(rec) !== f.needsNote) return false;
  if (f.tag?.trim()) {
    const t = f.tag.trim().replace(/^#+/, '').toLowerCase();
    if (!rec.tags.some((x) => x.toLowerCase() === t)) return false;
  }
  if (f.language?.trim() && lower(rec.snapshot?.language) !== f.language.trim().toLowerCase()) return false;
  if (!matchesCategory(rec, f.category)) return false;
  return matchesQuery(rec, f.query);
}

/** 用于排序的"最近活动时间"：最后一次 Star / Fork，没有则用创建时间 */
function activityAt(rec: RepoRecord): string {
  return rec.actions.at(-1)?.at ?? rec.createdAt;
}

export function toCompactItem(rec: RepoRecord): CompactItem {
  return {
    full_name: qualifiedName(rec),
    note: rec.note,
    category: rec.category,
    tags: rec.tags,
    language: rec.snapshot?.language ?? null,
    description: rec.snapshot?.description ?? null,
    starred_at: lastActionAt(rec, 'star'),
    version: fmtVersion(rec) || null,
    note_by: rec.noteBy,
    status: rec.status,
    ...(rec.formerNames?.length ? { former_names: rec.formerNames } : {}),
  };
}

export function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

/** 筛选 + 按最近活动倒序 + 截断 */
export function searchRecords(records: RepoRecord[], f: SearchFilters): SearchResult {
  const matched = records
    .filter((r) => matchesFilters(r, f))
    .sort((a, b) => activityAt(b).localeCompare(activityAt(a)) || a.fullName.localeCompare(b.fullName));
  const items = matched.slice(0, clampLimit(f.limit)).map(toCompactItem);
  return { total_matched: matched.length, returned: items.length, items };
}

/** 不区分大小写查找一条记录；当前名字找不到时再按改名前的旧名找 */
export function findRecord(records: Iterable<RepoRecord>, name: string): RepoRecord | undefined {
  const { platform, fullName } = parseQualifiedName(name);
  const key = fullName.toLowerCase();
  let byFormer: RepoRecord | undefined;
  for (const r of records) {
    if ((r.platform ?? DEFAULT_PLATFORM) !== platform) continue;
    if (r.fullName.toLowerCase() === key) return r;
    if (!byFormer && r.formerNames?.some((n) => n.toLowerCase() === key)) byFormer = r;
  }
  return byFormer;
}

export interface CollectionStats {
  total: number;
  by_status: Record<RepoStatus, number>;
  /** 还没写描述 */
  needs_note: number;
  /** 描述由 AI 整理、用户尚未确认 */
  needs_review: number;
  /** 分类及项目数（按数量倒序）；没有分类的记为 "未分类" */
  categories: { name: string; count: number }[];
  tags: { name: string; count: number }[];
}

const sortCounts = (list: { name: string; count: number }[]) =>
  list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));

/**
 * 统计。分类 / 标签统计全部记录（包括已取消 Star 的，便于 AI 了解完整的分类体系）；
 * needs_note / needs_review 只统计未取消 Star 的，与 search_stars 默认范围一致。
 */
export function collectionStats(records: RepoRecord[]): CollectionStats {
  const cats = new Map<string, number>();
  // 标签不区分大小写合并计数，展示第一次出现的写法
  const tags = new Map<string, { name: string; count: number }>();
  const by_status: Record<RepoStatus, number> = { starred: 0, unstarred: 0, forked: 0 };
  let needs_note = 0;
  let needs_review = 0;
  for (const r of records) {
    by_status[r.status]++;
    if (r.status !== 'unstarred') {
      if (needsNote(r)) needs_note++;
      if (needsReview(r)) needs_review++;
    }
    const cat = r.category || UNCATEGORIZED;
    cats.set(cat, (cats.get(cat) ?? 0) + 1);
    for (const t of r.tags) {
      const e = tags.get(t.toLowerCase());
      if (e) e.count++;
      else tags.set(t.toLowerCase(), { name: t, count: 1 });
    }
  }
  return {
    total: records.length,
    by_status,
    needs_note,
    needs_review,
    categories: sortCounts([...cats.entries()].map(([name, count]) => ({ name, count }))),
    tags: sortCounts([...tags.values()]),
  };
}

/** 按字符截断长文本（README） */
export function truncateText(text: string, maxChars: number): { content: string; truncated: boolean; total_chars: number } {
  const total_chars = text.length;
  if (total_chars <= maxChars) return { content: text, truncated: false, total_chars };
  return { content: text.slice(0, maxChars), truncated: true, total_chars };
}
