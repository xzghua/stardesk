import { describe, expect, it } from 'vitest';
import type { RepoRecord } from '../src/core/model';
import { newRecord } from '../src/core/records';
import {
  clampLimit,
  collectionStats,
  findRecord,
  matchesCategory,
  searchRecords,
  toCompactItem,
  truncateText,
} from '../mcp/src/query';

const rec = (fullName: string, at: string, patch: Partial<RepoRecord> = {}): RepoRecord => ({
  ...newRecord(fullName, at),
  actions: [{ type: 'star', at }],
  ...patch,
});

const snap = (description: string, language: string, topics: string[] = [], tag: string | null = null) => ({
  capturedAt: '2026-01-01T00:00:00.000Z',
  description,
  language,
  topics,
  stars: 1,
  license: null,
  defaultBranch: 'main',
  archived: false,
  version: { tag, sha: tag ? null : 'abcdef1234567' },
});

const records: RepoRecord[] = [
  rec('vercel/next.js', '2026-03-01T00:00:00.000Z', {
    note: 'React 全栈框架',
    category: '前端/框架',
    tags: ['React', 'SSR'],
    snapshot: snap('The React Framework', 'TypeScript', ['react', 'ssr'], 'v15.0.0'),
  }),
  rec('openai/evals', '2026-02-01T00:00:00.000Z', {
    note: '大模型评测框架',
    noteBy: 'agent',
    category: 'AI/评测',
    tags: ['LLM'],
    snapshot: snap('Evals is a framework for evaluating LLMs', 'Python', ['llm']),
  }),
  rec('pallets/flask', '2026-01-01T00:00:00.000Z', {
    snapshot: snap('The Python micro framework for building web applications.', 'Python'),
  }),
  rec('old/gone', '2026-04-01T00:00:00.000Z', { status: 'unstarred', category: 'AI', tags: ['llm'] }),
  rec('me/fork-only', '2025-12-01T00:00:00.000Z', { status: 'forked', category: 'AI' }),
];

const names = (r: { items: { full_name: string }[] }) => r.items.map((i) => i.full_name);

describe('searchRecords', () => {
  it('默认排除已取消 Star，按最近 Star 时间倒序', () => {
    expect(names(searchRecords(records, {}))).toEqual([
      'vercel/next.js',
      'openai/evals',
      'pallets/flask',
      'me/fork-only',
    ]);
  });

  it('status 筛选', () => {
    expect(names(searchRecords(records, { status: 'unstarred' }))).toEqual(['old/gone']);
    expect(names(searchRecords(records, { status: 'forked' }))).toEqual(['me/fork-only']);
    expect(searchRecords(records, { status: 'all' }).total_matched).toBe(5);
  });

  it('query 不区分大小写，多词为 AND，覆盖简介与 topics', () => {
    expect(names(searchRecords(records, { query: 'FRAMEWORK' }))).toEqual([
      'vercel/next.js',
      'openai/evals',
      'pallets/flask',
    ]);
    expect(names(searchRecords(records, { query: 'framework python' }))).toEqual(['pallets/flask']);
    expect(names(searchRecords(records, { query: '评测 llm' }))).toEqual(['openai/evals']);
    expect(names(searchRecords(records, { query: 'ssr' }))).toEqual(['vercel/next.js']);
    expect(names(searchRecords(records, { query: '  ' }))).toHaveLength(4);
    expect(searchRecords(records, { query: 'nothing-matches' }).total_matched).toBe(0);
  });

  it('category 精确或前缀匹配，"未分类" 匹配空分类', () => {
    expect(names(searchRecords(records, { category: 'AI' }))).toEqual(['openai/evals', 'me/fork-only']);
    expect(names(searchRecords(records, { category: 'ai/评测' }))).toEqual(['openai/evals']);
    expect(names(searchRecords(records, { category: '前端 / 框架 ' }))).toEqual(['vercel/next.js']);
    expect(names(searchRecords(records, { category: '未分类' }))).toEqual(['pallets/flask']);
    expect(matchesCategory(records[1]!, 'A')).toBe(false);
  });

  it('tag / language / needs_note', () => {
    expect(names(searchRecords(records, { tag: '#react' }))).toEqual(['vercel/next.js']);
    expect(names(searchRecords(records, { language: 'python' }))).toEqual(['openai/evals', 'pallets/flask']);
    expect(names(searchRecords(records, { needsNote: true }))).toEqual(['pallets/flask', 'me/fork-only']);
    expect(names(searchRecords(records, { needsNote: false }))).toEqual(['vercel/next.js', 'openai/evals']);
  });

  it('limit 截断但 total_matched 保留总数', () => {
    const r = searchRecords(records, { limit: 2 });
    expect(r.returned).toBe(2);
    expect(r.total_matched).toBe(4);
    expect(clampLimit(undefined)).toBe(30);
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(999)).toBe(200);
  });
});

describe('toCompactItem', () => {
  it('输出精简字段', () => {
    expect(toCompactItem(records[0]!)).toEqual({
      full_name: 'vercel/next.js',
      note: 'React 全栈框架',
      category: '前端/框架',
      tags: ['React', 'SSR'],
      language: 'TypeScript',
      description: 'The React Framework',
      starred_at: '2026-03-01T00:00:00.000Z',
      version: 'v15.0.0',
      note_by: 'user',
      status: 'starred',
    });
    const flask = toCompactItem(records[2]!);
    expect(flask.version).toBe('abcdef1');
    expect(toCompactItem(rec('a/b', '2026-01-01T00:00:00.000Z')).version).toBeNull();
  });
});

describe('findRecord', () => {
  it('不区分大小写', () => {
    expect(findRecord(records, ' Vercel/Next.JS ')?.fullName).toBe('vercel/next.js');
    expect(findRecord(records, 'x/y')).toBeUndefined();
  });
});

describe('collectionStats', () => {
  it('统计分类、标签与待处理数量', () => {
    const s = collectionStats(records);
    expect(s.total).toBe(5);
    expect(s.by_status).toEqual({ starred: 3, unstarred: 1, forked: 1 });
    // old/gone 已取消 Star 不计入；me/fork-only 与 pallets/flask 没写描述
    expect(s.needs_note).toBe(2);
    expect(s.needs_review).toBe(1);
    // 按数量倒序；数量相同时的顺序取决于 ICU 中文排序，这里不做断言
    expect(s.categories[0]).toEqual({ name: 'AI', count: 2 });
    expect(new Set(s.categories.slice(1))).toEqual(
      new Set([
        { name: 'AI/评测', count: 1 },
        { name: '前端/框架', count: 1 },
        { name: '未分类', count: 1 },
      ]),
    );
    // LLM 与 llm 合并计数，保留第一次出现的写法
    expect(s.tags[0]).toEqual({ name: 'LLM', count: 2 });
    expect(s.tags).toHaveLength(3);
  });
});

describe('truncateText', () => {
  it('超长时截断并给出总长度', () => {
    expect(truncateText('abcdef', 10)).toEqual({ content: 'abcdef', truncated: false, total_chars: 6 });
    expect(truncateText('abcdef', 4)).toEqual({ content: 'abcd', truncated: true, total_chars: 6 });
  });
});

describe('改名（formerNames）', () => {
  const renamed = rec('acme/new-name', '2026-05-01T00:00:00.000Z', { formerNames: ['acme/old-name'], note: '改过名' });
  const list = [...records, renamed];
  it('搜索也匹配旧名', () => {
    expect(searchRecords(list, { query: 'old-name' }).items.map((i) => i.full_name)).toEqual(['acme/new-name']);
  });
  it('精简条目只在有旧名时带 former_names', () => {
    expect(toCompactItem(renamed).former_names).toEqual(['acme/old-name']);
    expect('former_names' in toCompactItem(records[0]!)).toBe(false);
  });
  it('findRecord 按旧名也能找到，当前名优先', () => {
    expect(findRecord(list, 'ACME/old-name')?.fullName).toBe('acme/new-name');
    const clash = rec('acme/old-name', '2026-01-01T00:00:00.000Z');
    expect(findRecord([renamed, clash], 'acme/old-name')).toBe(clash);
  });
});
