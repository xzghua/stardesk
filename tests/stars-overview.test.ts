import { describe, expect, it } from 'vitest';
import { newRecord } from '../src/core/records';
import { buildStarsOverview } from '../src/core/stars-overview';
import type { RepoRecord } from '../src/core/model';

const rec = (name: string, patch: Partial<RepoRecord> = {}): RepoRecord => ({ ...newRecord(name, '2026-01-01T00:00:00Z'), ...patch });

describe('buildStarsOverview', () => {
  it('空收藏', () => {
    const o = buildStarsOverview([], []);
    expect(o.total).toBe(0);
    expect(o.categories).toEqual([]);
  });

  it('统计 + 分类树（父级汇总，按数量降序）', () => {
    const o = buildStarsOverview(
      [
        rec('a/1', { note: 'x', category: '公司/阿里', tags: ['cli'] }),
        rec('a/2', { note: 'y', category: '公司/阿里/中间件', tags: ['cli', 'go'] }),
        rec('a/3', { category: '公司/腾讯' }),
        rec('a/4', { note: 'z', category: 'AI', noteBy: 'agent' }),
        rec('a/5', {}),
        rec('a/6', { note: 'gone', category: 'AI', status: 'unstarred' }),
      ],
      [],
    );
    expect(o.total).toBe(5);
    expect(o.noted).toBe(3);
    expect(o.needsNote).toBe(2);
    expect(o.needsReview).toBe(1);
    expect(o.uncategorized).toBe(1);
    expect(o.categories.map((c) => [c.path, c.count])).toEqual([
      ['公司', 3],
      ['AI', 1],
    ]);
    const co = o.categories[0]!;
    expect(co.children.map((c) => [c.name, c.count])).toEqual([
      ['阿里', 2],
      ['腾讯', 1],
    ]);
    expect(co.children[0]!.children.map((c) => c.path)).toEqual(['公司/阿里/中间件']);
    expect(o.tags[0]).toEqual(['cli', 2]);
  });
});
