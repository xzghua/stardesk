/**
 * GitHub 以外的代码托管平台（Gitee、GitLab、Gitea/Forgejo/Codeberg）的统一接口。
 * GitHub 仍用 github-api.ts（Git Data API 能一次提交多个文件，能力更强）。
 */
import type { RepoSnapshot } from '../model';

export class ForgeError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ForgeError';
  }
}

/** 各平台仓库信息统一后的形状 */
export interface ForgeRepo {
  id: number;
  /** owner/repo；GitLab 为 group/sub/project */
  fullName: string;
  description: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  license: string | null;
  defaultBranch: string;
  archived: boolean;
  pushedAt: string | null;
  fork: boolean;
  parentFullName: string | null;
  private: boolean;
}

export interface FileWrite {
  path: string;
  content: string;
}

export interface ForgeClient {
  getUser(): Promise<{ login: string }>;
  getRepo(fullName: string): Promise<ForgeRepo>;
  /** 最新 release 的 tag；没有返回 null */
  getLatestTag(fullName: string): Promise<string | null>;
  /** 我 Star 的仓库，按页；starredAt 平台不提供时为 null */
  listStarred(page: number): Promise<{ items: { starredAt: string | null; repo: ForgeRepo }[]; hasNext: boolean }>;
  setStarred(fullName: string, starred: boolean): Promise<void>;
  getReadmeRaw(fullName: string): Promise<string | null>;
  /** 用平台的接口把 markdown 渲染成 HTML（相对链接按这个仓库解析）；不支持返回 null */
  renderMarkdown(fullName: string, text: string): Promise<string | null>;

  // ── 作为笔记仓库 ──
  /** 分支最新提交；分支不存在（空仓库）返回 null */
  getBranchSha(fullName: string, branch: string): Promise<string | null>;
  /** 某个提交下 dir 目录（递归）的文件：path → blob sha */
  listTree(fullName: string, sha: string, dir: string): Promise<Map<string, string>>;
  readBlob(fullName: string, blobSha: string): Promise<string>;
  /**
   * 写入 / 删除文件，返回新的分支 head。
   * existing：parent 提交下已存在的文件（path → blob sha），用来区分新建 / 更新，Gitea / Gitee 更新时还要带 sha。
   */
  writeFiles(
    fullName: string,
    branch: string,
    files: FileWrite[],
    deletions: string[],
    existing: Map<string, string>,
    message: string,
  ): Promise<string>;
}

/** 仓库信息 → Star 时记下的快照 */
export function toSnapshot(repo: ForgeRepo, tag: string | null, source: 'star' | 'import' = 'star'): RepoSnapshot {
  return {
    capturedAt: new Date().toISOString(),
    source,
    description: repo.description,
    language: repo.language,
    topics: repo.topics,
    stars: repo.stars,
    license: repo.license,
    defaultBranch: repo.defaultBranch,
    archived: repo.archived,
    version: { tag, sha: null },
  };
}

/** fetch 封装：非 2xx 抛 ForgeError，带上平台返回的错误信息 */
export type ReqInit = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

export async function request(url: string, init: ReqInit = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', ...init.headers };
  if (init.body && typeof init.body === 'string') headers['Content-Type'] ??= 'application/json';
  const res = await fetch(url, { ...init, headers, cache: 'no-store' });
  if (!res.ok && res.status !== 404 && res.status !== 304) throw await toForgeError(res);
  return res;
}

export async function toForgeError(res: Response): Promise<ForgeError> {
  let msg = `${res.status} ${res.statusText}`;
  try {
    const body = (await res.json()) as { message?: unknown; error?: unknown; error_description?: unknown };
    const m = body.message ?? body.error_description ?? body.error;
    if (m) msg = `${res.status} ${typeof m === 'string' ? m : JSON.stringify(m)}`;
  } catch {
    /* 非 JSON */
  }
  return new ForgeError(res.status, msg);
}

export async function jsonOr404<T>(res: Response): Promise<T | null> {
  if (res.status === 404) return null;
  if (!res.ok) throw await toForgeError(res);
  return (await res.json()) as T;
}

export async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw await toForgeError(res);
  return (await res.json()) as T;
}

/** 小并发执行，避免触发限流 */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += limit) out.push(...(await Promise.all(items.slice(i, i + limit).map(fn))));
  return out;
}

export const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');
