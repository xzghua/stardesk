/**
 * 数据源接口（API 模式 / 本地 git 模式），以及 API 模式的实现：笔记仓库的内存缓存。
 *
 * - 首次使用时整包读取分支 head 的全部记录
 * - 每次工具调用前查一次 head（1 个请求）；变化了就只拉变化的记录
 * - 写入：一次提交写多个文件；远端有新提交时刷新后重试
 */
import type { AgentUpdate } from '../../src/core/agent';
import { GitHubClient, GitHubError } from '../../src/core/github-api';
import { recordKey, type RepoRecord } from '../../src/core/model';
import {
  ConflictError,
  commitFiles,
  readAllRecords,
  readChangedRecords,
  resolveBranch,
  type StoreRef,
} from '../../src/core/remote-store';
import { commitFilesFor, commitMessage, planUpdates, type UpdateItemResult } from './updates';

const MAX_ATTEMPTS = 3;

export interface StoreConfig {
  token: string;
  owner: string;
  repo: string;
}

export interface UpdateOutcome {
  committed: boolean;
  commit: string | null;
  updated: number;
  results: UpdateItemResult[];
  /** 是否已推送到 GitHub（API 模式提交即推送） */
  pushed: boolean;
  /** 需要告诉使用者的问题，例如只提交到了本地、没能推送 */
  warning?: string;
}

/** 工具只依赖这个接口，与读写方式无关 */
export interface Store {
  readonly mode: 'git' | 'api';
  /** 展示给使用者的数据位置：owner/name 或本地路径 */
  readonly label: string;
  /** 读取全部记录（必要时先与远端同步） */
  all(): Promise<RepoRecord[]>;
  /** 强制与远端同步 */
  refresh(): Promise<void>;
  update(updates: AgentUpdate[], overwrite: boolean): Promise<UpdateOutcome>;
  /** 任意公开仓库的 README 原文；没有返回 null */
  readme(fullName: string): Promise<string | null>;
  /** 最近一次同步的问题（例如离线时只能用本地文件）；没有问题为 null */
  syncWarning(): string | null;
}

export class StarStore implements Store {
  readonly mode = 'api' as const;
  readonly client: GitHubClient;
  private ref: StoreRef | null = null;
  /** 缓存对应的提交；null 表示仓库为空（或尚未加载） */
  private head: string | null = null;
  private loaded = false;
  private records = new Map<string, RepoRecord>();
  private refreshing: Promise<void> | null = null;

  constructor(private cfg: StoreConfig) {
    this.client = new GitHubClient(cfg.token);
  }

  get fullName(): string {
    return `${this.cfg.owner}/${this.cfg.repo}`;
  }

  get label(): string {
    return this.fullName;
  }

  syncWarning(): string | null {
    return null;
  }

  readme(fullName: string): Promise<string | null> {
    return this.client.getReadmeRaw(fullName);
  }

  /** 保证缓存与远端 head 一致。并发调用复用同一次刷新。 */
  refresh(): Promise<void> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async all(): Promise<RepoRecord[]> {
    await this.refresh();
    return [...this.records.values()];
  }

  private async storeRef(): Promise<StoreRef> {
    if (!this.ref) {
      const branch = await resolveBranch(this.client, this.cfg.owner, this.cfg.repo);
      this.ref = { owner: this.cfg.owner, repo: this.cfg.repo, branch };
    }
    return this.ref;
  }

  private async doRefresh(): Promise<void> {
    const ref = await this.storeRef();
    const head = await this.client.getBranchHead(ref.owner, ref.repo, ref.branch);
    if (this.loaded && head === this.head) return;
    if (!head) {
      // 空仓库：插件还没写入过任何记录
      this.records.clear();
    } else if (this.loaded && this.head) {
      const changed = await readChangedRecords(this.client, ref, this.head, head);
      if (changed) for (const r of changed) this.records.set(recordKey(r.fullName, r.platform), r);
      else this.replaceAll(await readAllRecords(this.client, ref, head));
    } else {
      this.replaceAll(await readAllRecords(this.client, ref, head));
    }
    this.head = head;
    this.loaded = true;
  }

  private replaceAll(list: RepoRecord[]) {
    this.records = new Map(list.map((r) => [recordKey(r.fullName, r.platform), r]));
  }

  /** 应用一批 AI 整理结果，一次提交写入；冲突时刷新后重新应用（最多 3 次） */
  async update(updates: AgentUpdate[], overwrite: boolean): Promise<UpdateOutcome> {
    for (let attempt = 1; ; attempt++) {
      await this.refresh();
      const now = new Date().toISOString();
      const plan = planUpdates([...this.records.values()], updates, now, overwrite);
      const parent = this.head;
      if (!plan.changed.length || !parent) {
        return { committed: false, commit: null, updated: 0, results: plan.results, pushed: false };
      }
      const ref = await this.storeRef();
      try {
        const commit = await commitFiles(this.client, ref, parent, commitFilesFor(plan, now), commitMessage(plan.changed.length));
        // 新提交 = 旧 head + 本次改动，缓存直接前进，免去再拉一次
        for (const r of plan.changed) this.records.set(recordKey(r.fullName, r.platform), r);
        this.head = commit;
        return { committed: true, commit, updated: plan.changed.length, results: plan.results, pushed: true };
      } catch (e) {
        if (e instanceof ConflictError && attempt < MAX_ATTEMPTS) continue;
        throw e;
      }
    }
  }
}

/** 把 GitHub 错误翻译成对使用者有帮助的提示 */
export function describeError(e: unknown, storeRepo: string, tokenSource: 'env' | 'gh' = 'env'): string {
  if (e instanceof ConflictError) return `写入失败：${e.message}（已重试 ${MAX_ATTEMPTS} 次），请稍后再试。`;
  if (e instanceof GitHubError) {
    if (e.status === 401) {
      return tokenSource === 'gh'
        ? `gh CLI 的登录凭证无效或已过期，请重新执行 gh auth login：${e.message}`
        : `GitHub 令牌无效或已过期（GITHUB_TOKEN）：${e.message}`;
    }
    if (e.status === 403) {
      return `GitHub 拒绝访问（可能是令牌权限不足，或触发了限流）：${e.message}。令牌需要对 ${storeRepo} 有 Contents 读写权限。`;
    }
    if (e.status === 404) return `找不到资源（检查 STARS_REPO=${storeRepo} 是否正确、令牌是否有权访问）：${e.message}`;
    return `GitHub API 错误：${e.message}`;
  }
  return e instanceof Error ? e.message : String(e);
}
