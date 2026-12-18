import { describe, expect, it } from 'vitest';
import { applyAgentUpdate } from '../src/core/agent';
import { DEFAULT_FILTER, applyFilter, buildRows, describeFilter, facets } from '../src/core/filters';
import { healthOf, updateInfo, type LiveState } from '../src/core/insights';
import { UNCATEGORIZED } from '../src/core/model';
import { applyNote, applySnapshot, applyStar, applyUnstar } from '../src/core/records';
import { snap } from './records.test';

const T = '2026-12-17T00:00:00.000Z';
const live = (p: Partial<LiveState>): LiveState => ({
  key: 'a/b',
  checkedAt: T,
  latestTag: null,
  pushedAt: T,
  archived: false,
  stars: 10,
  description: null,
  language: 'Go',
  topics: [],
  baselineTag: null,
  seenTag: null,
  ...p,
});

describe('insights', () => {
  const rec = applySnapshot(applyStar(undefined, 'a/b', T), { repoId: 1, fullName: 'a/b', snapshot: snap(T, 'v1') }, T);
  it('新版本：与 Star 时版本对比，点过知道了不再提示', () => {
    expect(updateInfo(rec, live({ latestTag: 'v2' }))).toEqual({ from: 'v1', to: 'v2' });
    expect(updateInfo(rec, live({ latestTag: 'v1' }))).toBeNull();
    expect(updateInfo(rec, live({ latestTag: 'v2', seenTag: 'v2' }))).toBeNull();
  });
  it('导入的记录用 baselineTag 对比', () => {
    const imp = applySnapshot(applyStar(undefined, 'a/b', T), { repoId: 1, fullName: 'a/b', snapshot: snap(T, null, 'import') }, T);
    expect(updateInfo(imp, live({ latestTag: 'v3', baselineTag: 'v3' }))).toBeNull();
    expect(updateInfo(imp, live({ latestTag: 'v4', baselineTag: 'v3' }))).toEqual({ from: 'v3', to: 'v4' });
  });
  it('健康度', () => {
    const now = Date.parse('2027-12-31T00:00:00Z');
    expect(healthOf(live({ archived: true }), now)).toBe('archived');
    expect(healthOf(live({ pushedAt: '2026-01-01T00:00:00Z' }), now)).toBe('stale');
    expect(healthOf(live({ pushedAt: '2027-06-01T00:00:00Z' }), now)).toBeNull();
    expect(healthOf(undefined)).toBeNull();
  });
});

describe('filters', () => {
  const recs = [
    applyNote(applyStar(undefined, 'go/fiber', '2026-01-01T00:00:00Z'), 'go/fiber', { note: 'Go web 框架', category: '后端/Go', tags: ['web'] }, T),
    applyNote(applyStar(undefined, 'py/uv', '2026-02-01T00:00:00Z'), 'py/uv', { note: '包管理', category: '工具', tags: ['在用'] }, T),
    applyStar(undefined, 'x/empty', '2026-03-01T00:00:00Z'),
    applyUnstar(applyNote(applyStar(undefined, 'old/gone', '2025-01-01T00:00:00Z'), 'old/gone', { note: '旧', category: '后端' }, T), T),
  ];
  const rows = buildRows(recs, [live({ key: 'go/fiber', latestTag: 'v2', baselineTag: 'v1' })]);

  it('默认排除已取消 Star，按 Star 时间倒序', () => {
    expect(applyFilter(rows, DEFAULT_FILTER).map((r) => r.rec.fullName)).toEqual(['x/empty', 'py/uv', 'go/fiber']);
  });
  it('分类包含子分类；未分类', () => {
    expect(applyFilter(rows, { ...DEFAULT_FILTER, category: '后端' }).map((r) => r.rec.fullName)).toEqual(['go/fiber']);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, category: UNCATEGORIZED }).map((r) => r.rec.fullName)).toEqual(['x/empty']);
  });
  it('关键词 AND、标签、视图', () => {
    expect(applyFilter(rows, { ...DEFAULT_FILTER, q: 'go web' }).length).toBe(1);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, q: '#在用' }).map((r) => r.rec.fullName)).toEqual(['py/uv']);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, tag: 'WEB' }).length).toBe(1);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, view: 'needs_note' }).map((r) => r.rec.fullName)).toEqual(['x/empty']);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, view: 'updates' }).map((r) => r.rec.fullName)).toEqual(['go/fiber']);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, status: 'unstarred' }).map((r) => r.rec.fullName)).toEqual(['old/gone']);
  });
  it('分面统计含父级分类', () => {
    const f = facets(rows, 'active');
    expect(f.total).toBe(3);
    expect(f.categories.map((c) => [c.path, c.count])).toEqual([
      ['工具', 1],
      ['后端', 1],
      ['后端/Go', 1],
      [UNCATEGORIZED, 1],
    ]);
    expect(f.views.needs_note).toBe(1);
    expect(f.views.updates).toBe(1);
    expect(describeFilter({ ...DEFAULT_FILTER, view: 'updates', tag: 'web' })).toBe('有新版本 · #web');
  });
});

describe('applyAgentUpdate', () => {
  const base = applyStar(undefined, 'a/b', T);
  it('空描述可以写，标记为 agent', () => {
    const r = applyAgentUpdate(base, { fullName: 'a/b', note: 'AI 描述', category: 'AI', tags: ['x'] }, T);
    expect(r.status).toBe('updated');
    expect(r.record?.noteBy).toBe('agent');
    expect(r.record?.category).toBe('AI');
  });
  it('不覆盖用户写的描述和分类，标签合并', () => {
    const user = applyNote(base, 'a/b', { note: '我写的', category: '工具', tags: ['a'] }, T);
    const r = applyAgentUpdate(user, { fullName: 'a/b', note: 'AI', category: 'AI', tags: ['b'] }, T);
    expect(r.skipped).toEqual(['note', 'category']);
    expect(r.record?.note).toBe('我写的');
    expect(r.record?.noteBy).toBe('user');
    expect(r.record?.tags).toEqual(['a', 'b']);
  });
  it('overwrite 时覆盖', () => {
    const user = applyNote(base, 'a/b', { note: '我写的', category: '工具' }, T);
    const r = applyAgentUpdate(user, { fullName: 'a/b', note: 'AI', category: 'AI' }, T, true);
    expect(r.record?.note).toBe('AI');
    expect(r.record?.category).toBe('AI');
  });
  it('AI 写过的描述可以被 AI 更新；无变化返回 unchanged；不存在返回 not_found', () => {
    const ai = applyNote(base, 'a/b', { note: '旧 AI' }, T, 'agent');
    expect(applyAgentUpdate(ai, { fullName: 'a/b', note: '新 AI' }, T).record?.note).toBe('新 AI');
    expect(applyAgentUpdate(ai, { fullName: 'a/b', note: '旧 AI' }, T).status).toBe('unchanged');
    expect(applyAgentUpdate(undefined, { fullName: 'x/y', note: 'n' }, T).status).toBe('not_found');
  });
});
