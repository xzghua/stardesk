/**
 * 本地 git 模式：在 os.tmpdir() 里用真实 git 建一个裸仓库（充当 GitHub）+ 两个 clone
 * （一个给 MCP 服务，一个模拟浏览器插件 / 用户在别处的修改）。不访问网络，不读用户的 git 全局配置。
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RepoRecord } from '../src/core/model';
import { repoFilePath } from '../src/core/paths';
import { newRecord, parseRemoteRecord, serializeRecord } from '../src/core/records';
import { GitStore, makeGitRunner, validateGitDir, type GitRunner } from '../mcp/src/git-store';
import { fetchPublicReadme, README_CANDIDATES } from '../mcp/src/readme-fetch';

// 每个用例都要跑几十次真实 git，机器慢时容易超过默认 5 秒
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const T0 = '2026-01-01T00:00:00.000Z';
const rec = (fullName: string, patch: Partial<RepoRecord> = {}): RepoRecord => ({ ...newRecord(fullName, T0), ...patch });

const savedEnv: Record<string, string | undefined> = {};
let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'gsn-mcp-git-'));
  const globalCfg = join(root, 'gitconfig');
  writeFileSync(globalCfg, '[user]\n\tname = Test\n\temail = test@example.invalid\n[init]\n\tdefaultBranch = main\n[commit]\n\tgpgsign = false\n');
  // 隔离用户自己的 git 配置（签名、hooks、凭证等）
  for (const [k, v] of Object.entries({ GIT_CONFIG_GLOBAL: globalCfg, GIT_CONFIG_NOSYSTEM: '1' })) {
    savedEnv[k] = process.env[k];
    process.env[k] = v;
  }
});

afterAll(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  rmSync(root, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

let n = 0;
let bare: string;
let mine: string; // MCP 服务用的 clone
let other: string; // 模拟插件 / 别处的修改

function writeRecord(dir: string, r: RepoRecord) {
  mkdirSync(join(dir, 'repos'), { recursive: true });
  writeFileSync(join(dir, repoFilePath(r.fullName)), serializeRecord(r));
}

/** 在 other 里改一条记录并推送 */
function pushFromOther(r: RepoRecord, message = 'plugin: edit') {
  git(other, 'pull', '-q', '--rebase');
  writeRecord(other, r);
  git(other, 'add', '-A');
  git(other, 'commit', '-q', '-m', message);
  git(other, 'push', '-q');
}

const remoteRecord = (fullName: string) => parseRemoteRecord(git(bare, 'show', `main:${repoFilePath(fullName)}`));

beforeEach(() => {
  const base = join(root, `case${++n}`);
  bare = join(base, 'remote.git');
  mine = join(base, 'mine');
  other = join(base, 'other');
  mkdirSync(base, { recursive: true });
  git(base, 'init', '-q', '--bare', '-b', 'main', bare);
  git(base, 'clone', '-q', bare, other);
  writeRecord(other, rec('a/one'));
  writeRecord(other, rec('b/two', { note: '用户写的', category: '工具' }));
  writeRecord(other, rec('c/new-name', { formerNames: ['c/old-name'] }));
  writeFileSync(join(other, 'README.md'), '# init\n');
  git(other, 'add', '-A');
  git(other, 'commit', '-q', '-m', 'init');
  git(other, 'push', '-q', '-u', 'origin', 'main');
  git(base, 'clone', '-q', bare, mine);
});

describe('validateGitDir', () => {
  it('接受仓库根目录', async () => {
    expect(await validateGitDir(mine)).toEqual({ dir: mine });
  });
  it('目录不存在 / 不是 git 仓库 / 子目录 / 不像 Star 仓库时给出说明', async () => {
    const missing = await validateGitDir(join(root, 'nope'));
    expect('error' in missing && missing.error).toMatch(/不存在[\s\S]*git clone/);
    const plain = join(root, `plain${n}`);
    mkdirSync(plain);
    expect(await validateGitDir(plain)).toMatchObject({ error: expect.stringMatching(/不是 git 仓库/) });
    expect(await validateGitDir(join(mine, 'repos'))).toMatchObject({ error: expect.stringMatching(/根目录/) });
    const unrelated = join(root, `unrelated${n}`);
    mkdirSync(unrelated);
    git(unrelated, 'init', '-q');
    writeFileSync(join(unrelated, 'x.txt'), 'x');
    git(unrelated, 'add', '-A');
    git(unrelated, 'commit', '-q', '-m', 'x');
    expect(await validateGitDir(unrelated)).toMatchObject({ error: expect.stringMatching(/不是 StarDesk 的笔记仓库/) });
  });
  it('空仓库（还没有提交）可以', async () => {
    const fresh = join(root, `fresh${n}`);
    mkdirSync(fresh);
    git(fresh, 'init', '-q');
    expect(await validateGitDir(fresh)).toEqual({ dir: fresh });
  });
});

describe('GitStore', () => {
  it('读取记录；最多每 30 秒拉取一次', async () => {
    let t = 0;
    const calls: string[] = [];
    const real = makeGitRunner(mine);
    const spy: GitRunner = (args, o) => (calls.push(args[0]!), real(args, o));
    const store = new GitStore({ dir: mine, git: spy, clock: () => t });
    expect((await store.all()).map((r) => r.fullName).sort()).toEqual(['a/one', 'b/two', 'c/new-name']);
    expect(store.syncWarning()).toBeNull();

    pushFromOther(rec('d/four', { note: '插件新加的' }));
    t = 10_000;
    expect(await store.all()).toHaveLength(3); // 节流：还没拉
    expect(calls.filter((c) => c === 'pull')).toHaveLength(1);
    t = 31_000;
    expect(await store.all()).toHaveLength(4);
    expect(calls.filter((c) => c === 'pull')).toHaveLength(2);
  });

  it('写入：一次提交 + 推送到远端，重新生成 README，保护用户内容', async () => {
    const store = new GitStore({ dir: mine });
    const out = await store.update(
      [
        { fullName: 'a/one', note: 'AI 描述', category: 'AI' },
        { fullName: 'b/two', note: '覆盖？', tags: ['x'] },
        { fullName: 'c/old-name', note: '旧名也行' },
        { fullName: 'z/none', note: '不存在' },
      ],
      false,
    );
    expect(out).toMatchObject({ committed: true, pushed: true, updated: 3 });
    expect(out.warning).toBeUndefined();
    expect(out.results.map((r) => r.status)).toEqual(['updated', 'updated', 'updated', 'not_found']);
    expect(out.results[1]!.skipped).toEqual(['note']);
    // 已经落到"GitHub"（裸仓库）
    expect(git(bare, 'rev-parse', 'main').trim()).toBe(out.commit);
    expect(git(bare, 'log', '-1', '--format=%s', 'main').trim()).toBe('agent: 整理 3 个项目');
    expect(remoteRecord('a/one')).toMatchObject({ note: 'AI 描述', noteBy: 'agent', category: 'AI' });
    expect(remoteRecord('b/two')).toMatchObject({ note: '用户写的', noteBy: 'user', tags: ['x'] });
    expect(remoteRecord('c/new-name')).toMatchObject({ note: '旧名也行' });
    expect(git(bare, 'show', 'main:README.md')).toContain('AI 描述');
    expect(git(mine, 'status', '--porcelain').trim()).toBe('');
  });

  it('推送被拒（插件刚写了描述）：拉取后基于最新内容重新应用，用户写的描述受保护', async () => {
    const real = makeGitRunner(mine);
    let raced = false;
    const racing: GitRunner = async (args, o) => {
      if (args[0] === 'push' && !raced) {
        raced = true;
        // 就在 MCP 推送之前，用户在插件里给 a/one 写了描述
        pushFromOther(rec('a/one', { note: '用户刚写的', updatedAt: '2026-06-01T00:00:00.000Z' }), 'plugin: user note');
      }
      return real(args, o);
    };
    const store = new GitStore({ dir: mine, git: racing });
    const out = await store.update([{ fullName: 'a/one', note: 'AI 描述', tags: ['t'] }], false);

    expect(raced).toBe(true);
    expect(out).toMatchObject({ committed: true, pushed: true, updated: 1 });
    expect(out.results[0]!.skipped).toEqual(['note']);
    expect(remoteRecord('a/one')).toMatchObject({ note: '用户刚写的', noteBy: 'user', tags: ['t'] });
    // 线性历史：init → 插件提交 → agent 提交；没有被撤回的那次提交
    expect(git(bare, 'log', '--format=%s', 'main').trim().split('\n')).toEqual([
      'agent: 整理 1 个项目',
      'plugin: user note',
      'init',
    ]);
    expect(git(mine, 'rev-parse', 'HEAD').trim()).toBe(git(bare, 'rev-parse', 'main').trim());
  });

  it('远端不可用：读取用本地文件并提示；写入只提交到本地并明确说明未推送', async () => {
    git(mine, 'remote', 'set-url', 'origin', join(root, 'does-not-exist.git'));
    const store = new GitStore({ dir: mine });
    expect(await store.all()).toHaveLength(3);
    expect(store.syncWarning()).toMatch(/无法从远端拉取.*本地文件/);

    const before = git(bare, 'rev-parse', 'main').trim();
    const out = await store.update([{ fullName: 'a/one', note: 'AI 描述' }], false);
    expect(out).toMatchObject({ committed: true, pushed: false });
    expect(out.warning).toMatch(/已提交到本地仓库[\s\S]*推送到 GitHub 失败/);
    expect(git(mine, 'log', '-1', '--format=%s').trim()).toBe('agent: 整理 1 个项目');
    expect(git(bare, 'rev-parse', 'main').trim()).toBe(before);
  });

  it('没有改动时不提交', async () => {
    const store = new GitStore({ dir: mine });
    const head = git(mine, 'rev-parse', 'HEAD').trim();
    const out = await store.update([{ fullName: 'b/two', note: '别的' }], false);
    expect(out).toMatchObject({ committed: false, pushed: false, updated: 0 });
    expect(git(mine, 'rev-parse', 'HEAD').trim()).toBe(head);
  });

  it('只提交自己写的文件，不带上使用者的其他改动', async () => {
    writeFileSync(join(mine, 'notes.txt'), 'mine');
    git(mine, 'add', 'notes.txt');
    const store = new GitStore({ dir: mine });
    const out = await store.update([{ fullName: 'a/one', note: 'AI 描述' }], false);
    expect(out.pushed).toBe(true);
    expect(git(bare, 'show', '--name-only', '--format=', 'main').trim().split('\n').sort()).toEqual(['README.md', 'repos/a__one.json']);
    expect(git(mine, 'status', '--porcelain').trim()).toBe('A  notes.txt');
  });
});

describe('fetchPublicReadme', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('依次尝试常见文件名，不带令牌请求 raw.githubusercontent.com', async () => {
    const urls: string[] = [];
    const fake = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      urls.push(String(u));
      expect(JSON.stringify(init?.headers ?? {})).not.toMatch(/authorization/i);
      return String(u).endsWith('/README') ? new Response('plain readme') : new Response('nf', { status: 404 });
    });
    expect(await fetchPublicReadme('o/r', fake as typeof fetch)).toBe('plain readme');
    expect(urls).toEqual(README_CANDIDATES.slice(0, 4).map((f) => `https://raw.githubusercontent.com/o/r/HEAD/${f}`));
  });

  it('全部 404 返回 null；其他错误抛出', async () => {
    const nf = vi.fn(async () => new Response('nf', { status: 404 }));
    expect(await fetchPublicReadme('o/r', nf as typeof fetch)).toBeNull();
    expect(nf).toHaveBeenCalledTimes(README_CANDIDATES.length);
    const boom = vi.fn(async () => new Response('x', { status: 500 }));
    await expect(fetchPublicReadme('o/r', boom as typeof fetch)).rejects.toThrow(/HTTP 500/);
  });

  it('README 是符号链接时跟随到目标文件', async () => {
    const fake = vi.fn(async (u: string | URL | Request) => {
      const url = String(u);
      if (url.endsWith('/HEAD/README.md')) return new Response('packages/next/README.md');
      if (url.endsWith('/HEAD/packages/next/README.md')) return new Response('# Next.js\n\nreal content');
      return new Response('nf', { status: 404 });
    });
    expect(await fetchPublicReadme('vercel/next.js', fake as typeof fetch)).toBe('# Next.js\n\nreal content');
    // 普通的一行 README 不当作链接
    const plain = vi.fn(async () => new Response('Hello World!\n'));
    expect(await fetchPublicReadme('o/r', plain as typeof fetch)).toBe('Hello World!\n');
    expect(plain).toHaveBeenCalledTimes(1);
  });

  it('GitStore.readme 使用注入的 fetch', async () => {
    const fake = vi.fn(async () => new Response('# hi'));
    const store = new GitStore({ dir: mine, fetchImpl: fake as typeof fetch });
    expect(await store.readme('a/b')).toBe('# hi');
  });
});
