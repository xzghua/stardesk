/**
 * 存储位置（笔记仓库）的读写接口。每种平台一个实现，同步逻辑只依赖这个接口。
 *
 * GitHub：Git Data API，一次提交写任意多个文件；读用 zipball + compare
 * 其他平台在 v0.4 第二轮加入（GitLab 多文件 commits API、Gitea 多文件 contents API、Gitee 逐文件提交）
 */
import type { Account, RemoteStore } from './accounts';
import { GitHubClient } from './github-api';
import { kvGet, kvSet } from './db';
import type { RepoRecord } from './model';
import {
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

/** 创建存储位置的读写实现；该平台暂不支持作为存储位置时抛错 */
export function createBackend(store: RemoteStore, account: Account | undefined): StoreBackend {
  if (!account?.token) throw new Error(`存储位置「${store.label}」缺少账号令牌`);
  switch (store.kind) {
    case 'github':
      return new GitHubStoreBackend(store, account);
    default:
      throw new Error(`暂不支持把笔记存到 ${store.kind}`);
  }
}
