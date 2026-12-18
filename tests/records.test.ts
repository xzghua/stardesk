import { describe, expect, it } from 'vitest';
import type { RepoSnapshot } from '../src/core/model';
import {
  applyFork,
  applyImportedStar,
  applyNote,
  applySnapshot,
  applyStar,
  applyUnstar,
  lastActionAt,
  mergeRecords,
  needsNote,
  needsReview,
  normalizeCategory,
  normalizeTags,
  parseRemoteRecord,
  serializeRecord,
} from '../src/core/records';

const T1 = '2026-12-17T01:00:00.000Z';
const T2 = '2026-12-17T02:00:00.000Z';
const T3 = '2026-12-17T03:00:00.000Z';

export const snap = (capturedAt: string, tag: string | null, source: 'star' | 'import' = 'star'): RepoSnapshot => ({
  capturedAt,
  source,
  description: 'desc',
  language: 'Python',
  topics: [],
  stars: 1,
  license: null,
  defaultBranch: 'main',
  archived: false,
  version: { tag, sha: null },
});

describe('状态变更', () => {
  it('star → note → unstar', () => {
    let r = applyStar(undefined, 'a/b', T1);
    expect(r.status).toBe('starred');
    expect(r.tags).toEqual([]);
    expect(lastActionAt(r, 'star')).toBe(T1);
    r = applyNote(r, 'a/b', { note: '  好项目 ', category: ' AI / 评测 /', tags: ['#web', ' 在用 ', 'Web'] }, T2);
    expect(r.note).toBe('好项目');
    expect(r.category).toBe('AI/评测');
    expect(r.tags).toEqual(['web', '在用']);
    r = applyUnstar(r, T3);
    expect(r.status).toBe('unstarred');
    expect(r.note).toBe('好项目');
    expect(r.actions.map((a) => a.type)).toEqual(['star', 'unstar']);
  });

  it('applyNote 只改传入的字段', () => {
    const r = applyNote(applyStar(undefined, 'a/b', T1), 'a/b', { note: 'x', category: 'C', tags: ['t'] }, T1);
    const r2 = applyNote(r, 'a/b', { tags: ['u'] }, T2);
    expect(r2.note).toBe('x');
    expect(r2.category).toBe('C');
    expect(r2.tags).toEqual(['u']);
  });

  it('AI 写描述标记为 agent；用户确认后变回 user', () => {
    let r = applyNote(applyStar(undefined, 'a/b', T1), 'a/b', { note: 'AI 写的' }, T2, 'agent');
    expect(r.noteBy).toBe('agent');
    expect(needsReview(r)).toBe(true);
    // AI 只改分类不应改变作者
    r = applyNote(r, 'a/b', { category: 'X' }, T2, 'agent');
    expect(r.noteBy).toBe('agent');
    r = applyNote(r, 'a/b', { note: 'AI 写的' }, T3);
    expect(r.noteBy).toBe('user');
    expect(needsReview(r)).toBe(false);
    expect(needsNote(applyStar(undefined, 'c/d', T1))).toBe(true);
  });

  it('fork 过的项目取消 star 后状态为 forked', () => {
    let r = applyFork(undefined, 'a/b', 'me/b', { note: '改一下', tags: ['fork'] }, T1);
    expect(r.status).toBe('forked');
    expect(r.tags).toEqual(['fork']);
    r = applyStar(r, 'a/b', T2);
    expect(r.status).toBe('starred');
    r = applyUnstar(r, T3);
    expect(r.status).toBe('forked');
    expect(r.forkFullName).toBe('me/b');
  });

  it('snapshot 只写第一次', () => {
    let r = applyStar(undefined, 'a/b', T1);
    r = applySnapshot(r, { repoId: 1, fullName: 'A/b', snapshot: snap(T1, 'v1') }, T1);
    r = applySnapshot(r, { repoId: 1, fullName: 'A/b', snapshot: snap(T2, 'v2') }, T2);
    expect(r.snapshot?.version.tag).toBe('v1');
    expect(r.fullName).toBe('A/b');
    expect(r.repoId).toBe(1);
  });

  it('normalize', () => {
    expect(normalizeCategory('')).toBe('');
    expect(normalizeCategory('/前端//构建工具/')).toBe('前端/构建工具');
    expect(normalizeTags(['a', 'A', ' ', '##b'])).toEqual(['a', 'b']);
  });
});

describe('applyImportedStar', () => {
  const meta = { repoId: 9, fullName: 'a/b', snapshot: snap(T3, null, 'import') };
  it('没有记录时新建，使用 GitHub 的 starred_at', () => {
    const r = applyImportedStar(undefined, T1, meta, T3)!;
    expect(r.status).toBe('starred');
    expect(lastActionAt(r, 'star')).toBe(T1);
    expect(r.createdAt).toBe(T1);
    expect(r.snapshot?.source).toBe('import');
  });
  it('已有完整记录时不改动', () => {
    const r = applySnapshot(applyStar(undefined, 'a/b', T1), { ...meta, snapshot: snap(T1, 'v1') }, T1);
    expect(applyImportedStar(r, T1, meta, T3)).toBeNull();
  });
  it('补全缺失字段但不动笔记', () => {
    const r = applyNote(undefined, 'a/b', { note: '手写' }, T2);
    const n = applyImportedStar(r, T1, meta, T3)!;
    expect(n.note).toBe('手写');
    expect(n.repoId).toBe(9);
    expect(n.actions.map((a) => a.type)).toEqual(['star']);
  });
});

describe('mergeRecords', () => {
  it('较新的字段胜出，actions 取并集，snapshot 保留最早', () => {
    const base = applyStar(undefined, 'a/b', T1);
    const local = { ...applyNote(base, 'a/b', { note: '本地', category: 'X', tags: ['l'] }, T3), snapshot: snap(T2, 'v2') };
    const remote = {
      ...applyUnstar(applyNote(base, 'a/b', { note: '远端', category: 'Y' }, T2), T2),
      updatedAt: T2,
      snapshot: snap(T1, 'v1'),
      repoId: 42,
    };
    const m = mergeRecords(local, remote);
    expect(m.note).toBe('本地');
    expect(m.category).toBe('X');
    expect(m.tags).toEqual(['l']);
    expect(m.repoId).toBe(42);
    expect(m.snapshot?.version.tag).toBe('v1');
    expect(m.actions.map((a) => a.type)).toEqual(['star', 'unstar']);
    expect(mergeRecords(remote, local)).toEqual(m);
  });
});

describe('序列化', () => {
  it('serialize → parse 往返一致', () => {
    const r = applyNote(applyStar(undefined, 'a/b', T1), 'a/b', { note: '中文 ✓', category: 'AI', tags: ['x'] }, T2);
    expect(parseRemoteRecord(serializeRecord(r))).toEqual(r);
  });
  it('兼容 v0.1 文件（没有 tags / noteBy）', () => {
    const r = parseRemoteRecord('{"fullName":"a/b","note":"旧"}')!;
    expect(r.tags).toEqual([]);
    expect(r.noteBy).toBe('user');
  });
  it('拒绝非法内容', () => {
    expect(parseRemoteRecord('not json')).toBeNull();
    expect(parseRemoteRecord('{"note":"x"}')).toBeNull();
  });
});
