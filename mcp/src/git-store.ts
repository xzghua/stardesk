/**
 * 本地 git 模式：读写笔记仓库的本地 clone，用系统 git 同步。
 *
 * MCP 服务不需要任何令牌——拉取 / 推送用的是你电脑上已有的 git 凭证（SSH key、credential helper、gh auth）。
 * - 读：最多每 30 秒 git pull --rebase --autostash 一次；离线 / 没有上游时直接用本地文件，并在结果里提示
 * - 写：写 repos/*.json + README.md → git commit → git push；推送被拒（远端有新提交）时撤回本地提交、
 *   重新拉取，并基于最新内容重新应用（用户刚写的内容依然受保护），最多 3 次
 * - 所有 git 调用都用 spawn 传参数数组，不经过 shell
 */
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AgentUpdate } from '../../src/core/agent';
import type { RepoRecord } from '../../src/core/model';
import { isRecordFilePath } from '../../src/core/paths';
import { parseRemoteRecord } from '../../src/core/records';
import { fetchPublicReadme } from './readme-fetch';
import type { Store, UpdateOutcome } from './store';
import { commitFilesFor, commitMessage, planUpdates } from './updates';

const MAX_ATTEMPTS = 3;
export const PULL_INTERVAL_MS = 30_000;
const LOCAL_TIMEOUT_MS = 30_000;
const NETWORK_TIMEOUT_MS = 60_000;

export interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** 在仓库目录下执行 git，参数原样传给进程（不经过 shell） */
export type GitRunner = (args: string[], opts?: { timeoutMs?: number }) => Promise<GitResult>;

export function makeGitRunner(dir: string): GitRunner {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    // 绝不等待输入凭证：没有可用凭证时立即失败
    GIT_TERMINAL_PROMPT: '0',
    // 英文输出，便于识别"推送被拒"等情况
    LC_ALL: 'C',
    LANGUAGE: 'C',
  };
  return (args, opts = {}) =>
    new Promise((resolve) => {
      const timeoutMs = opts.timeoutMs ?? LOCAL_TIMEOUT_MS;
      // spawn 参数数组，不经过 shell。detached：新会话、没有控制终端，
      // ssh 等无法在终端里弹出密码提示把服务卡住（execFile 不支持这个选项）
      const child = spawn('git', ['-C', dir, ...args], {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        windowsHide: true,
      });
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
      child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
      const timer = setTimeout(() => {
        timedOut = true;
        // detached 时 git 是进程组组长：连同它启动的 ssh 一起结束
        try {
          if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }, timeoutMs);
      child.on('error', (e: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: e.code === 'ENOENT' ? '找不到 git 命令，请先安装 git。' : e.message });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (timedOut) {
          resolve({ code: -1, stdout, stderr: `git ${args[0]} 超时未完成（可能在等待凭证或网络不通）。${stderr}` });
        } else resolve({ code: code ?? -1, stdout, stderr });
      });
    });
}

export class GitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitError';
  }
}

const firstLines = (s: string, n = 3) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('hint:'))
    .slice(0, n)
    .join(' / ');

/** 推送被拒是因为远端有新提交（可以拉取后重试），而不是权限 / 网络问题 */
const isRejected = (out: string) => /\[rejected\]|non-fast-forward|fetch first|cannot lock ref/i.test(out);

/** 启动时校验 STARS_DIR；返回仓库根目录或错误说明 */
export async function validateGitDir(dir: string, git: GitRunner = makeGitRunner(dir)): Promise<{ dir: string } | { error: string }> {
  try {
    if (!(await stat(dir)).isDirectory()) return { error: `STARS_DIR 不是目录：${dir}` };
  } catch {
    return { error: `STARS_DIR 指向的目录不存在：${dir}。请先 git clone 你的笔记仓库，例如：\n  git clone git@github.com:<你>/my-github-stars.git ${dir}` };
  }
  const top = await git(['rev-parse', '--show-toplevel']);
  if (top.code !== 0) {
    if (/找不到 git/.test(top.stderr)) return { error: top.stderr };
    return { error: `STARS_DIR 不是 git 仓库：${dir}。请指向笔记仓库（my-github-stars）的本地 clone。` };
  }
  const root = top.stdout.trim();
  if ((await realpath(dir)) !== (await realpath(root))) {
    return { error: `STARS_DIR 应指向仓库根目录：${root}（当前为 ${dir}）。` };
  }
  const exists = async (p: string) => stat(join(root, p)).then(() => true, () => false);
  const unborn = (await git(['rev-parse', '--verify', '-q', 'HEAD'])).code !== 0;
  if (!unborn && !(await exists('repos')) && !(await exists('README.md'))) {
    return { error: `${root} 看起来不是 StarDesk 的笔记仓库（没有 repos/ 目录，也没有 README.md）。` };
  }
  // 与仓库根目录是同一个位置（已比较 realpath），保留使用者给的写法，便于提示
  return { dir };
}

export interface GitStoreOptions {
  dir: string;
  git?: GitRunner;
  fetchImpl?: typeof fetch;
  pullIntervalMs?: number;
  clock?: () => number;
}

interface Upstream {
  remote: string;
  /** 远端分支名 */
  branch: string;
}

export class GitStore implements Store {
  readonly mode = 'git' as const;
  readonly label: string;
  private readonly dir: string;
  private readonly git: GitRunner;
  private readonly fetchImpl: typeof fetch | undefined;
  private readonly pullIntervalMs: number;
  private readonly clock: () => number;
  private lastPullAt = Number.NEGATIVE_INFINITY;
  private warning: string | null = null;
  /** 串行化所有 git 操作，避免读写交错 */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(opts: GitStoreOptions) {
    this.dir = opts.dir;
    this.label = opts.dir;
    this.git = opts.git ?? makeGitRunner(opts.dir);
    this.fetchImpl = opts.fetchImpl;
    this.pullIntervalMs = opts.pullIntervalMs ?? PULL_INTERVAL_MS;
    this.clock = opts.clock ?? Date.now;
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  syncWarning(): string | null {
    return this.warning;
  }

  readme(fullName: string): Promise<string | null> {
    return fetchPublicReadme(fullName, this.fetchImpl);
  }

  refresh(): Promise<void> {
    return this.exclusive(async () => {
      await this.pull();
    });
  }

  all(): Promise<RepoRecord[]> {
    return this.exclusive(async () => {
      if (this.clock() - this.lastPullAt >= this.pullIntervalMs) await this.pull();
      return this.readRecords();
    });
  }

  update(updates: AgentUpdate[], overwrite: boolean): Promise<UpdateOutcome> {
    return this.exclusive(() => this.doUpdate(updates, overwrite));
  }

  // ---- 内部 ----

  private async run(args: string[], timeoutMs?: number): Promise<string> {
    const r = await this.git(args, { timeoutMs });
    if (r.code !== 0) throw new GitError(`git ${args[0]} 失败：${firstLines(r.stderr) || `退出码 ${r.code}`}`);
    return r.stdout;
  }

  private async upstream(): Promise<Upstream | null> {
    const b = await this.git(['symbolic-ref', '--short', '-q', 'HEAD']);
    const local = b.stdout.trim();
    if (b.code !== 0 || !local) return null;
    const cfg = async (key: string) => {
      const r = await this.git(['config', '--get', key]);
      return r.code === 0 ? r.stdout.trim() : '';
    };
    let remote = await cfg(`branch.${local}.remote`);
    if (!remote || remote === '.') {
      const remotes = (await this.git(['remote'])).stdout.split('\n').map((s) => s.trim()).filter(Boolean);
      remote = remotes.includes('origin') ? 'origin' : (remotes[0] ?? '');
    }
    if (!remote) return null;
    const merge = (await cfg(`branch.${local}.merge`)).replace(/^refs\/heads\//, '');
    return { remote, branch: merge || local };
  }

  private async rebaseInProgress(): Promise<boolean> {
    for (const p of ['rebase-merge', 'rebase-apply']) {
      const r = await this.git(['rev-parse', '--git-path', p]);
      if (r.code === 0 && (await stat(join(this.dir, r.stdout.trim())).then(() => true, () => false))) return true;
    }
    return false;
  }

  /** 拉取远端；失败不抛错，记下提示（返回值同 this.warning） */
  private async pull(): Promise<string | null> {
    this.lastPullAt = this.clock();
    const up = await this.upstream();
    if (!up) {
      this.warning = '本地仓库没有配置远端（或处于 detached HEAD），只读写本地文件，不会推送到 GitHub。';
      return this.warning;
    }
    const r = await this.git(['pull', '--rebase', '--autostash', '--no-edit', up.remote, up.branch], {
      timeoutMs: NETWORK_TIMEOUT_MS,
    });
    if (r.code === 0) {
      this.warning = null;
    } else if (/couldn't find remote ref/i.test(r.stderr)) {
      // 远端还是空仓库：正常情况
      this.warning = null;
    } else {
      if (await this.rebaseInProgress()) await this.git(['rebase', '--abort']);
      this.warning = `无法从远端拉取最新内容（${firstLines(r.stderr)}），暂时使用本地文件 ${this.dir} 中的内容。`;
    }
    return this.warning;
  }

  private async readRecords(): Promise<RepoRecord[]> {
    const root = join(this.dir, 'repos');
    let entries: { name: string; isDirectory(): boolean }[];
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch {
      return [];
    }
    // repos/<a>__<b>.json（GitHub）和 repos/<平台>/<a>__<b>.json（其他平台）
    const files: string[] = [];
    for (const e of entries) {
      if (!e.isDirectory()) files.push(e.name);
      else for (const n of await readdir(join(root, e.name)).catch(() => [] as string[])) files.push(`${e.name}/${n}`);
    }
    const out: RepoRecord[] = [];
    for (const rel of files) {
      if (!isRecordFilePath(`repos/${rel}`)) continue;
      const rec = parseRemoteRecord(await readFile(join(root, rel), 'utf8').catch(() => ''));
      if (rec) out.push(rec);
    }
    return out;
  }

  private async head(): Promise<string | null> {
    const r = await this.git(['rev-parse', '--verify', '-q', 'HEAD']);
    return r.code === 0 ? r.stdout.trim() : null;
  }

  /** 没有配置 git 身份时用一个默认身份提交，避免 commit 失败 */
  private async identityArgs(): Promise<string[]> {
    const has = async (k: string) => (await this.git(['config', '--get', k])).stdout.trim() !== '';
    const args: string[] = [];
    if (!(await has('user.name'))) args.push('-c', 'user.name=stardesk-mcp');
    if (!(await has('user.email'))) args.push('-c', 'user.email=stardesk-mcp@localhost');
    return args;
  }

  private async doUpdate(updates: AgentUpdate[], overwrite: boolean): Promise<UpdateOutcome> {
    for (let attempt = 1; ; attempt++) {
      const pullWarning = await this.pull();
      const now = new Date().toISOString();
      const plan = planUpdates(await this.readRecords(), updates, now, overwrite);
      if (!plan.changed.length) {
        return { committed: false, commit: null, updated: 0, results: plan.results, pushed: false, ...(pullWarning ? { warning: pullWarning } : {}) };
      }

      const prevHead = await this.head();
      const files = commitFilesFor(plan, now);
      for (const f of files) {
        const abs = join(this.dir, f.path);
        await mkdir(dirname(abs), { recursive: true });
        await writeFile(abs, f.content, 'utf8');
      }
      const paths = files.map((f) => f.path);
      await this.run(['add', '--', ...paths]);
      // 只提交这些文件，不带上使用者暂存的其他改动
      await this.run([...(await this.identityArgs()), 'commit', '--no-verify', '-q', '-m', commitMessage(plan.changed.length), '--', ...paths]);
      const commit = (await this.head())!;
      const base = { committed: true, commit, updated: plan.changed.length, results: plan.results };

      const up = await this.upstream();
      if (!up) {
        return { ...base, pushed: false, warning: `已提交到本地仓库 ${this.dir}（${commit.slice(0, 7)}），但没有配置远端，未推送到 GitHub。` };
      }
      const push = await this.git(['push', '--porcelain', up.remote, `HEAD:refs/heads/${up.branch}`], { timeoutMs: NETWORK_TIMEOUT_MS });
      if (push.code === 0) {
        this.warning = null;
        return { ...base, pushed: true };
      }

      const reason = firstLines(push.stderr || push.stdout);
      // 远端有新提交：撤回本次提交，拉取后基于最新内容重新应用
      if (isRejected(`${push.stderr}\n${push.stdout}`) && attempt < MAX_ATTEMPTS && prevHead) {
        const reset = await this.git(['reset', '--keep', prevHead]);
        if (reset.code === 0) continue;
      }
      return {
        ...base,
        pushed: false,
        warning:
          `已提交到本地仓库 ${this.dir}（${commit.slice(0, 7)}），但推送到 GitHub 失败：${reason}。` +
          `浏览器插件暂时看不到这些修改；请检查网络 / git 凭证后在该目录执行 git pull --rebase && git push。`,
      };
    }
  }
}
