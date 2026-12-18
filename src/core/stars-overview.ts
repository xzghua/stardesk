/**
 * GitHub stars 列表页（github.com/{user}?tab=stars）用的数据：
 * - 整个收藏的统计（总数、待补充、新版本、分类分布、常用标签）
 * - 单个仓库的记录 + 推导出的状态（新版本 / 健康度 / Star 时间）
 * 纯函数，便于测试。
 */
import { facets, buildRows, type Row } from './filters';
import type { Health, LiveState, UpdateInfo } from './insights';
import { UNCATEGORIZED, type RepoRecord } from './model';

export interface CategoryNode {
  /** 完整路径，如 "公司/阿里" */
  path: string;
  /** 最后一级名字，如 "阿里" */
  name: string;
  /** 含所有子分类的数量 */
  count: number;
  children: CategoryNode[];
}

export interface StarsOverview {
  /** 当前收藏（不含已取消 Star） */
  total: number;
  noted: number;
  needsNote: number;
  needsReview: number;
  updates: number;
  stale: number;
  archived: number;
  renamed: number;
  uncategorized: number;
  /** 分类树：顶层按数量降序，子级同样 */
  categories: CategoryNode[];
  /** 常用标签（按次数降序，最多 20 个） */
  tags: [string, number][];
}

/** 列表页上单个仓库的数据 */
export interface StarRowData {
  record: RepoRecord;
  update: UpdateInfo | null;
  health: Health;
  starredAt: string;
}

export function toStarRow(r: Row): StarRowData {
  return { record: r.rec, update: r.update, health: r.health, starredAt: r.starredAt };
}

export function buildStarsOverview(records: RepoRecord[], lives: LiveState[], now = Date.now()): StarsOverview {
  const rows = buildRows(records, lives, now);
  const fc = facets(rows, 'active');

  // facets 给出的是扁平的"路径 → 数量"（父级已汇总），这里还原成树
  const nodes = new Map<string, CategoryNode>();
  const roots: CategoryNode[] = [];
  let uncategorized = 0;
  // 先父后子：按层级处理
  for (const c of [...fc.categories].sort((a, b) => a.depth - b.depth)) {
    if (c.path === UNCATEGORIZED) {
      uncategorized = c.count;
      continue;
    }
    const parts = c.path.split('/');
    const node: CategoryNode = { path: c.path, name: parts[parts.length - 1] ?? c.path, count: c.count, children: [] };
    nodes.set(c.path, node);
    const parent = parts.length > 1 ? nodes.get(parts.slice(0, -1).join('/')) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortTree = (list: CategoryNode[]) => {
    list.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path, 'zh-CN'));
    for (const n of list) sortTree(n.children);
  };
  sortTree(roots);

  return {
    total: fc.total,
    noted: fc.total - fc.views.needs_note,
    needsNote: fc.views.needs_note,
    needsReview: fc.views.needs_review,
    updates: fc.views.updates,
    stale: fc.views.stale,
    archived: fc.views.archived,
    renamed: fc.views.renamed,
    uncategorized,
    categories: roots,
    tags: fc.tags.slice(0, 20),
  };
}
