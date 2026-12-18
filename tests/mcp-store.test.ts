/**
 * StarStore 的缓存刷新与写入流程，用内存里的假 GitHub（替换全局 fetch）测试，不访问网络。
 */
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RepoRecord } from '../src/core/model';
import { repoFilePath } from '../src/core/paths';
import { newRecord, parseRemoteRecord, serializeRecord } from '../src/core/records';
import { StarStore } from '../mcp/src/store';

type Files = Map<string, string>;

class FakeGitHub {
  commits = new Map<string, Files>();
  trees = new Map<string, Files>();
  head = '';
  calls: string[] = [];
  /** 下一次 PATCH ref 前，模拟别人（插件）抢先提交 */
  raceOnce: ((files: Files) => void) | null = null;
  private seq = 0;

  constructor(records: RepoRecord[]) {
    const files: Files = new Map(records.map((r) => [repoFilePath(r.fullName), serializeRecord(r)]));
    files.set('README.md', '# init\n');
    this.head = this.addCommit(files);
  }

  addCommit(files: Files): string {
    const sha = `c${++this.seq}`;
    this.commits.set(sha, files);
    return sha;
  }

  /** 模拟插件推送一条记录 */
  pushRecord(r: RepoRecord) {
    const files = new Map(this.commits.get(this.head)!);
    files.set(repoFilePath(r.fullName), serializeRecord(r));
    this.head = this.addCommit(files);
  }

  fetch = async (input: string | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const path = url.pathname.replace(/^\/repos\/o\/r/, '');
    this.calls.push(`${method} ${path}`);
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
    let m: RegExpExecArray | null;

    if (path === '' && method === 'GET') return json({ default_branch: 'main' });
    if (path === '/git/ref/heads/main') return json({ object: { sha: this.head } });
    if ((m = /^\/zipball\/(\w+)$/.exec(path))) {
      const files = this.commits.get(m[1]!)!;
      const zip = zipSync(Object.fromEntries([...files].map(([p, t]) => [`o-r-${m![1]}/${p}`, strToU8(t)])));
      return new Response(zip);
    }
    if ((m = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(path))) {
      const a = this.commits.get(m[1]!)!;
      const b = this.commits.get(m[2]!)!;
      const files = [...b].filter(([p, t]) => a.get(p) !== t).map(([filename]) => ({ filename, status: 'modified' }));
      return json({ files });
    }
    if ((m = /^\/contents\/(.+)$/.exec(path))) {
      const text = this.commits.get(url.searchParams.get('ref')!)?.get(decodeURIComponent(m[1]!));
      return text === undefined ? json({ message: 'Not Found' }, 404) : new Response(text);
    }
    if ((m = /^\/git\/commits\/(\w+)$/.exec(path))) return json({ tree: { sha: `t-${m[1]}` } });
    if (path === '/git/trees' && method === 'POST') {
      const body = JSON.parse(String(init.body)) as { base_tree: string; tree: { path: string; content: string }[] };
      const files = new Map(this.commits.get(body.base_tree.slice(2))!);
      for (const f of body.tree) files.set(f.path, f.content);
      const sha = `tree${++this.seq}`;
      this.trees.set(sha, files);
      return json({ sha });
    }
    if (path === '/git/commits' && method === 'POST') {
      const body = JSON.parse(String(init.body)) as { tree: string; parents: string[] };
      const sha = this.addCommit(this.trees.get(body.tree)!);
      this.parents.set(sha, body.parents[0]!);
      return json({ sha });
    }
    if (path === '/git/refs/heads/main' && method === 'PATCH') {
      if (this.raceOnce) {
        const race = this.raceOnce;
        this.raceOnce = null;
        const files = new Map(this.commits.get(this.head)!);
        race(files);
        this.head = this.addCommit(files);
      }
      const body = JSON.parse(String(init.body)) as { sha: string };
      if (this.parents.get(body.sha) !== this.head) return json({ message: 'Update is not a fast forward' }, 422);
      this.head = body.sha;
      return json({});
    }
    return json({ message: `unexpected ${method} ${path}` }, 500);
  };

  parents = new Map<string, string>();

  record(fullName: string): RepoRecord | null {
    const t = this.commits.get(this.head)!.get(repoFilePath(fullName));
    return t ? parseRemoteRecord(t) : null;
  }
}

const T0 = '2026-01-01T00:00:00.000Z';
const rec = (fullName: string, patch: Partial<RepoRecord> = {}): RepoRecord => ({ ...newRecord(fullName, T0), ...patch });

let gh: FakeGitHub;
let store: StarStore;

beforeEach(() => {
  gh = new FakeGitHub([rec('a/one'), rec('b/two', { note: '用户写的', category: '工具' })]);
  vi.stubGlobal('fetch', gh.fetch);
  store = new StarStore({ token: 't', owner: 'o', repo: 'r' });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('StarStore', () => {
  it('首次整包读取，head 不变时只查一次 head', async () => {
    expect((await store.all()).map((r) => r.fullName).sort()).toEqual(['a/one', 'b/two']);
    gh.calls = [];
    await store.all();
    expect(gh.calls).toEqual(['GET /git/ref/heads/main']);
  });

  it('head 变化时只拉变化的记录', async () => {
    await store.all();
    gh.pushRecord(rec('c/three', { note: '新的' }));
    gh.calls = [];
    const all = await store.all();
    expect(all.map((r) => r.fullName).sort()).toEqual(['a/one', 'b/two', 'c/three']);
    expect(gh.calls.some((c) => c.startsWith('GET /zipball'))).toBe(false);
    expect(gh.calls.some((c) => c.startsWith('GET /compare'))).toBe(true);
  });

  it('一次提交写入多条记录和 README，并保护用户内容', async () => {
    const out = await store.update(
      [
        { fullName: 'a/one', note: 'AI 描述', category: 'AI' },
        { fullName: 'B/Two', note: '覆盖？', tags: ['x'] },
        { fullName: 'z/none', note: '不存在' },
      ],
      false,
    );
    expect(out.committed).toBe(true);
    expect(out.updated).toBe(2);
    expect(out.results.map((r) => r.status)).toEqual(['updated', 'updated', 'not_found']);
    expect(out.results[1]!.skipped).toEqual(['note']);
    expect(gh.calls.filter((c) => c === 'POST /git/commits')).toHaveLength(1);
    expect(gh.record('a/one')).toMatchObject({ note: 'AI 描述', noteBy: 'agent', category: 'AI' });
    expect(gh.record('b/two')).toMatchObject({ note: '用户写的', noteBy: 'user', tags: ['x'] });
    expect(gh.commits.get(gh.head)!.get('README.md')).toContain('AI 描述');
    // 缓存直接前进到新提交，不需要重新下载
    gh.calls = [];
    expect((await store.all()).find((r) => r.fullName === 'a/one')?.note).toBe('AI 描述');
    expect(gh.calls).toEqual(['GET /git/ref/heads/main']);
  });

  it('提交时远端有新提交：刷新后基于最新内容重新应用', async () => {
    await store.all();
    // 插件在此期间让用户给 a/one 写了描述
    gh.raceOnce = (files) =>
      files.set(repoFilePath('a/one'), serializeRecord(rec('a/one', { note: '用户刚写的', updatedAt: '2026-06-01T00:00:00.000Z' })));
    const out = await store.update([{ fullName: 'a/one', note: 'AI 描述', tags: ['t'] }], false);
    expect(out.committed).toBe(true);
    expect(out.results[0]!.skipped).toEqual(['note']);
    expect(gh.record('a/one')).toMatchObject({ note: '用户刚写的', noteBy: 'user', tags: ['t'] });
  });

  it('没有改动时不提交', async () => {
    const out = await store.update([{ fullName: 'b/two', note: '别的' }], false);
    expect(out).toMatchObject({ committed: false, updated: 0 });
    expect(gh.calls.some((c) => c === 'POST /git/commits')).toBe(false);
  });
});
