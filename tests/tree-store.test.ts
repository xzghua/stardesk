import { beforeEach, describe, expect, it, vi } from 'vitest';

// kv 用内存代替 IndexedDB
const kv = new Map<string, unknown>();
vi.mock('../src/core/db', () => ({
  kvGet: async (k: string) => kv.get(k),
  kvSet: async (k: string, v: unknown) => void kv.set(k, v),
}));

import type { RemoteStore } from '../src/core/accounts';
import { gitBlobSha } from '../src/core/encoding';
import type { FileWrite, ForgeClient, ForgeRepo } from '../src/core/forges';
import { newRecord, serializeRecord } from '../src/core/records';
import { ConflictError } from '../src/core/remote-store';
import { TreeStoreBackend } from '../src/core/store-backend';

const sha = (s: string) => gitBlobSha(new TextEncoder().encode(s));

/** 内存里的「平台」：一个分支，提交 = 文件快照 */
class FakeForge implements ForgeClient {
  commits: { id: string; files: Map<string, string> }[] = [];
  blobs = new Map<string, string>();
  calls = { readBlob: 0, listTree: 0, write: 0 };
  lastWrite: { files: FileWrite[]; deletions: string[]; existing: Map<string, string> } | null = null;

  async getUser() {
    return { login: 'me' };
  }
  async getRepo(): Promise<ForgeRepo> {
    return { id: 1, fullName: 'me/notes', description: null, language: null, topics: [], stars: 0, license: null, defaultBranch: 'main', archived: false, pushedAt: null, fork: false, parentFullName: null, private: true };
  }
  async getLatestTag() {
    return null;
  }
  async listStarred() {
    return { items: [], hasNext: false };
  }
  async setStarred() {}
  async getReadmeRaw() {
    return null;
  }
  async renderMarkdown() {
    return null;
  }
  async getBranchSha() {
    return this.commits.at(-1)?.id ?? null;
  }
  async listTree(_r: string, id: string, dir: string) {
    this.calls.listTree++;
    const c = this.commits.find((x) => x.id === id)!;
    const out = new Map<string, string>();
    for (const [p, s] of c.files) if (!dir || p.startsWith(`${dir}/`)) out.set(p, s);
    return out;
  }
  async readBlob(_r: string, s: string) {
    this.calls.readBlob++;
    return this.blobs.get(s)!;
  }
  async writeFiles(_r: string, _b: string, files: FileWrite[], deletions: string[], existing: Map<string, string>, _m = "") {
    this.calls.write++;
    this.lastWrite = { files, deletions, existing };
    const next = new Map(this.commits.at(-1)?.files ?? []);
    for (const f of files) {
      const s = await sha(f.content);
      this.blobs.set(s, f.content);
      next.set(f.path, s);
    }
    for (const d of deletions) next.delete(d);
    const id = `c${this.commits.length + 1}`;
    this.commits.push({ id, files: next });
    return id;
  }
}

const STORE: RemoteStore = { id: 's1', kind: 'gitlab', accountId: 'gitlab', repo: 'me/notes', label: 'notes' };
const NOW = '2026-12-18T00:00:00.000Z';
const file = (name: string, platform = 'gitlab') => {
  const rec = { ...newRecord(name, NOW, platform), note: `note of ${name}` };
  return { rec, path: platform === 'github' ? `repos/${name.replace('/', '__')}.json` : `repos/${platform}/${name.split('/').join('__')}.json`, content: serializeRecord(rec) };
};

describe('TreeStoreBackend', () => {
  let forge: FakeForge;
  let store: TreeStoreBackend;
  beforeEach(() => {
    kv.clear();
    forge = new FakeForge();
    store = new TreeStoreBackend(STORE, forge);
  });

  it('空仓库先写 README 初始化', async () => {
    const head = await store.head();
    expect(head).toBe('c1');
    expect(forge.commits[0]!.files.has('README.md')).toBe(true);
  });

  it('写入后增量读取只读变化的文件；新建 / 更新 / 删除区分正确', async () => {
    const h1 = await store.head();
    const a = file('grp/sub/a');
    const b = file('x/b', 'gitee');
    const h2 = await store.commit(h1, [{ path: a.path, content: a.content }, { path: b.path, content: b.content }, { path: 'README.md', content: '# r' }], 'm', []);
    // README 已存在 → 带上它的 sha（更新），记录文件是新建
    expect(forge.lastWrite!.existing.has('README.md')).toBe(true);
    expect(forge.lastWrite!.existing.has(a.path)).toBe(false);

    // 读全部
    forge.calls.readBlob = 0;
    const all = await store.readAll(h2);
    expect(all.map((r) => r.fullName).sort()).toEqual(['grp/sub/a', 'x/b']);
    expect(all.find((r) => r.fullName === 'x/b')!.platform).toBe('gitee');

    // 别处（比如 MCP）改了 a：增量只读 a
    const a2 = { ...a, content: serializeRecord({ ...a.rec, note: 'changed' }) };
    await forge.writeFiles('', '', [{ path: a2.path, content: a2.content }], [], new Map(), 'remote');
    const h3 = forge.commits.at(-1)!.id;
    forge.calls.readBlob = 0;
    const changed = await store.readChanged(h2, h3);
    expect(changed!.map((r) => r.note)).toEqual(['changed']);
    expect(forge.calls.readBlob).toBe(1);

    // 删除：只删存在的文件
    const h4 = await store.commit(h3, [], 'del', [b.path, 'repos/nope.json']);
    expect(forge.commits.find((c) => c.id === h4)!.files.has(b.path)).toBe(false);
    expect(forge.lastWrite!.existing.has(b.path)).toBe(true);
  });

  it('自己提交后缓存的目录树对得上，下次增量不用整包重读', async () => {
    const h1 = await store.head();
    const a = file('o/a');
    const h2 = await store.commit(h1, [{ path: a.path, content: a.content }], 'm', []);
    forge.calls.listTree = 0;
    expect(await store.readChanged(h2, h2)).toEqual([]);
    expect(forge.calls.listTree).toBe(0);
  });

  it('分支被别人推进了 → ConflictError', async () => {
    const h1 = await store.head();
    await forge.writeFiles('', '', [{ path: 'x.txt', content: '1' }], [], new Map(), 'other');
    await expect(store.commit(h1, [], 'm', [])).rejects.toBeInstanceOf(ConflictError);
  });
});
