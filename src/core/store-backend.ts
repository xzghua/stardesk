/**
 * 存储位置（笔记仓库）的读写接口。每种平台一个实现，同步逻辑只依赖这个接口。
 *
 * GitHub：Git Data API，一次提交写任意多个文件；读用 zipball + compare
 * 其他平台（TreeStoreBackend）：读用「目录树对比」——缓存上次的 path → blob sha，只读取 sha 变了的文件；
 *   写由各平台实现（GitLab 多文件 commits API、Gitea 多文件 contents API、Gitee 逐文件提交）
 */
import type { Account, RemoteStore } from './accounts';
import { GitHubClient } from './github-api';
import { kvGet, kvSet } from './db';
import { gitBlobSha } from './encoding';
import { createForgeClient, mapLimit, type ForgeClient } from './forges';
import { isRecordFilePath } from './paths';
import { parseRemoteRecord } from './records';
import type { RepoRecord } from './model';
import {
  ConflictError,
  commitFiles,
  ensureHead,
  readAllRecords,
  readChangedRecords,
  resolveBranch,
  type StoreRef,
} from './remote-store';

export interface FileWrite {
  path: string;
  content: string;
}

export interface StoreBackend {
  readonly store: RemoteStore;
  /** 当前 head；仓库为空时先初始化 */
  head(): Promise<string>;
  /** 读取某个提交下的全部记录 */
  readAll(head: string): Promise<RepoRecord[]>;
  /** base → head 之间变化的记录；无法增量时返回 null */
  readChanged(base: string, head: string): Promise<RepoRecord[] | null>;
  /** 文件在 head 下是否存在 */
  exists(path: string, head: string): Promise<boolean>;
  /** 基于 parent 提交写入 / 删除文件；远端有新提交时抛出 ConflictError */
  commit(parent: string, files: FileWrite[], message: string, deletions: string[]): Promise<string>;
}

/** 上次同步到的提交（GitHub 沿用旧版的键名，升级后不必整包重新拉取） */
export const headKey = (store: RemoteStore) => (store.kind === 'github' ? `head:${store.repo}` : `head:${store.id}`);
const branchKey = (store: RemoteStore) => (store.kind === 'github' ? `branch:${store.repo}` : `branch:${store.id}`);

export class GitHubStoreBackend implements StoreBackend {
  private client: GitHubClient;
  private ref: StoreRef | null = null;

  constructor(
    readonly store: RemoteStore,
    account: Account,
  ) {
    this.client = new GitHubClient(account.token);
  }

  private async getRef(): Promise<StoreRef> {
    if (this.ref) return this.ref;
    const [owner = '', repo = ''] = this.store.repo.split('/');
    let branch = this.store.branch || (await kvGet<string>(branchKey(this.store)));
    if (!branch) {
      branch = await resolveBranch(this.client, owner, repo);
      await kvSet(branchKey(this.store), branch);
    }
    this.ref = { owner, repo, branch };
    return this.ref;
  }

  async head(): Promise<string> {
    return ensureHead(this.client, await this.getRef());
  }

  async readAll(head: string): Promise<RepoRecord[]> {
    return readAllRecords(this.client, await this.getRef(), head);
  }

  async readChanged(base: string, head: string): Promise<RepoRecord[] | null> {
    return readChangedRecords(this.client, await this.getRef(), base, head);
  }

  async exists(path: string, head: string): Promise<boolean> {
    const ref = await this.getRef();
    return (await this.client.getRawFile(ref.owner, ref.repo, path, head)) !== null;
  }

  async commit(parent: string, files: FileWrite[], message: string, deletions: string[]): Promise<string> {
    return commitFiles(this.client, await this.getRef(), parent, files, message, deletions);
  }
}

interface TreeCache {
  sha: string;
  files: Record<string, string>;
}

const INIT_README = '# 我的 StarDesk\n\n由 [StarDesk](https://github.com/xzghua/stardesk) 自动维护的 Star 笔记。\n';

/** Gitee / GitLab / Gitea 的笔记仓库 */
export class TreeStoreBackend implements StoreBackend {
  private branch: string | null = null;

  constructor(
    readonly store: RemoteStore,
    private client: ForgeClient,
  ) {}

  private get treeKey() {
    return `tree:${this.store.id}`;
  }

  private async getBranch(): Promise<string> {
    if (this.branch) return this.branch;
    let b = this.store.branch || (await kvGet<string>(branchKey(this.store)));
    if (!b) {
      b = (await this.client.getRepo(this.store.repo)).defaultBranch;
      await kvSet(branchKey(this.store), b);
    }
    this.branch = b;
    return b;
  }

  async head(): Promise<string> {
    const branch = await this.getBranch();
    const sha = await this.client.getBranchSha(this.store.repo, branch);
    if (sha) return sha;
    // 空仓库：写一个 README 初始化分支
    const init = await this.client.writeFiles(this.store.repo, branch, [{ path: 'README.md', content: INIT_README }], [], new Map(), 'init');
    if (!init) throw new Error('初始化笔记仓库失败');
    return init;
  }

  /** head 下 repos/ 目录的文件；有缓存且对得上时直接用缓存 */
  private async tree(head: string): Promise<Map<string, string>> {
    const cached = await kvGet<TreeCache>(this.treeKey);
    if (cached?.sha === head) return new Map(Object.entries(cached.files));
    const t = await this.client.listTree(this.store.repo, head, 'repos');
    await kvSet(this.treeKey, { sha: head, files: Object.fromEntries(t) } satisfies TreeCache);
    return t;
  }

  private async readPaths(paths: string[], tree: Map<string, string>): Promise<RepoRecord[]> {
    const texts = await mapLimit(paths, 6, (p) => this.client.readBlob(this.store.repo, tree.get(p)!));
    return texts.map((t) => parseRemoteRecord(t)).filter((r): r is RepoRecord => !!r);
  }

  async readAll(head: string): Promise<RepoRecord[]> {
    const tree = await this.tree(head);
    return this.readPaths([...tree.keys()].filter(isRecordFilePath), tree);
  }

  async readChanged(base: string, head: string): Promise<RepoRecord[] | null> {
    const cached = await kvGet<TreeCache>(this.treeKey);
    if (cached?.sha !== base) return null;
    const tree = await this.tree(head);
    const changed = [...tree.entries()].filter(([p, sha]) => isRecordFilePath(p) && cached.files[p] !== sha).map(([p]) => p);
    return this.readPaths(changed, tree);
  }

  async exists(path: string, head: string): Promise<boolean> {
    return (await this.tree(head)).has(path);
  }

  async commit(parent: string, files: FileWrite[], message: string, deletions: string[]): Promise<string> {
    const branch = await this.getBranch();
    // 这些平台的写接口不能指定父提交：写之前确认分支没被别人动过
    const current = await this.client.getBranchSha(this.store.repo, branch);
    if (current && current !== parent) throw new ConflictError();
    const existing = await this.tree(parent);
    // README 在 repos/ 之外，不在缓存的目录树里，单独判断
    const all = new Map(existing);
    if (files.some((f) => f.path === 'README.md')) all.set('README.md', await this.readmeSha(parent));
    const commit = await this.client.writeFiles(this.store.repo, branch, files, deletions, all, message);

    // 本地算出新文件的 blob sha，更新目录树缓存：下次增量拉取不必整包重读
    const next = new Map(existing);
    for (const p of deletions) next.delete(p);
    for (const f of files) if (f.path.startsWith('repos/')) next.set(f.path, await gitBlobSha(new TextEncoder().encode(f.content)));
    await kvSet(this.treeKey, { sha: commit, files: Object.fromEntries(next) } satisfies TreeCache);
    return commit;
  }

  private async readmeSha(head: string): Promise<string> {
    const root = await this.client.listTree(this.store.repo, head, '');
    return root.get('README.md') ?? '';
  }
}

/** 创建存储位置的读写实现；该平台暂不支持作为存储位置时抛错 */
export function createBackend(store: RemoteStore, account: Account | undefined): StoreBackend {
  if (!account?.token) throw new Error(`存储位置「${store.label}」缺少账号令牌`);
  switch (store.kind) {
    case 'github':
      return new GitHubStoreBackend(store, account);
    default: {
      const client = createForgeClient(account);
      if (!client) throw new Error(`暂不支持把笔记存到 ${store.kind}`);
      return new TreeStoreBackend(store, client);
    }
  }
}
