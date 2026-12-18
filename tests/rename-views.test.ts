import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTER, applyFilter, buildRows, facets } from '../src/core/filters';
import type { LiveState } from '../src/core/insights';
import { applyNote, applyRename, applyStar, mergeRecords, parseRemoteRecord, serializeRecord } from '../src/core/records';

const T1 = '2026-01-01T00:00:00.000Z';
const T2 = '2026-06-01T00:00:00.000Z';

describe('applyRename', () => {
  it('记录旧名字和改名动作，笔记保留', () => {
    const r = applyRename(applyNote(applyStar(undefined, 'old/repo', T1), 'old/repo', { note: 'n' }, T1), 'new/repo', T2);
    expect(r.fullName).toBe('new/repo');
    expect(r.formerNames).toEqual(['old/repo']);
    expect(r.note).toBe('n');
    expect(r.actions.at(-1)).toMatchObject({ type: 'rename', from: 'old/repo', to: 'new/repo' });
  });
  it('只改大小写不算改名；改回旧名不重复记录', () => {
    const a = applyStar(undefined, 'a/b', T1);
    expect(applyRename(a, 'A/b', T2).formerNames).toEqual([]);
    const twice = applyRename(applyRename(a, 'x/y', T2), 'a/b', T2);
    expect(twice.formerNames).toEqual(['x/y']);
  });
  it('合并时 formerNames 取并集且不含当前名字；序列化往返', () => {
    const a = applyRename(applyStar(undefined, 'o/1', T1), 'o/2', T1);
    const b = applyRename(a, 'o/3', T2);
    const m = mergeRecords(a, b);
    expect(m.fullName).toBe('o/3');
    expect(m.formerNames.sort()).toEqual(['o/1', 'o/2']);
    expect(parseRemoteRecord(serializeRecord(m))).toEqual(m);
  });
});

describe('新视图', () => {
  const live = (key: string, p: Partial<LiveState>): LiveState => ({
    key, checkedAt: T2, latestTag: null, pushedAt: T2, archived: false, stars: 1, description: null, language: null, topics: [], baselineTag: null, seenTag: null, ...p,
  });
  const recs = [
    applyStar(undefined, 'a/stale', T1),
    applyStar(undefined, 'a/arch', T1),
    applyRename(applyStar(undefined, 'a/old', T1), 'a/new', T2),
  ];
  const rows = buildRows(recs, [live('a/stale', { pushedAt: '2024-01-01T00:00:00Z' }), live('a/arch', { archived: true })], Date.parse('2026-12-17T00:00:00Z'));
  it('一年未更新 / 已归档 / 改过名 分开筛选', () => {
    expect(applyFilter(rows, { ...DEFAULT_FILTER, view: 'stale' }).map((r) => r.rec.fullName)).toEqual(['a/stale']);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, view: 'archived' }).map((r) => r.rec.fullName)).toEqual(['a/arch']);
    expect(applyFilter(rows, { ...DEFAULT_FILTER, view: 'renamed' }).map((r) => r.rec.fullName)).toEqual(['a/new']);
    // 用旧名字也能搜到
    expect(applyFilter(rows, { ...DEFAULT_FILTER, q: 'a/old' }).map((r) => r.rec.fullName)).toEqual(['a/new']);
    const f = facets(rows, 'active');
    expect([f.views.stale, f.views.archived, f.views.renamed]).toEqual([1, 1, 1]);
  });
});
