import { base64ToUtf8, utf8ToBase64 } from './encoding';

export class GitHubError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

export interface ApiRepo {
  id: number;
  full_name: string;
  private: boolean;
  fork: boolean;
  description: string | null;
  language: string | null;
  topics?: string[];
  stargazers_count: number;
  license: { spdx_id: string | null; name: string } | null;
  default_branch: string;
  archived: boolean;
  pushed_at: string | null;
  parent?: { full_name: string; default_branch: string; archived: boolean; stargazers_count: number; description: string | null };
  html_url?: string;
  permissions?: { push?: boolean; admin?: boolean; pull?: boolean };
}

const API = 'https://api.github.com';

const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

/**
 * GitHub REST API 的最小封装。token 为空时以匿名身份请求（公开仓库，60 次/小时）。
 */
export class GitHubClient {
  constructor(private token: string) {}

  private async req(path: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
    const headers: Record<string, string> = { Accept: accept };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (init.body) headers['Content-Type'] = 'application/json';
    return fetch(path.startsWith('http') ? path : API + path, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      cache: 'no-store',
    });
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.req(path, init);
    if (!res.ok) throw await toError(res);
    return (await res.json()) as T;
  }

  getUser(): Promise<{ login: string }> {
    return this.json('/user');
  }

  getRepo(fullName: string): Promise<ApiRepo> {
    return this.json(`/repos/${fullName}`);
  }

  async getLatestRelease(fullName: string): Promise<{ tag_name: string } | null> {
    const res = await this.req(`/repos/${fullName}/releases/latest`);
    if (res.status === 404) return null;
    if (!res.ok) throw await toError(res);
    return res.json();
  }

  getCommit(fullName: string, ref: string): Promise<{ sha: string }> {
    return this.json(`/repos/${fullName}/commits/${encodeURIComponent(ref)}`);
  }

  /** 读取文件；不存在（或仓库为空）返回 null */
  async getFile(owner: string, repo: string, path: string): Promise<{ sha: string; text: string } | null> {
    const res = await this.req(`/repos/${owner}/${repo}/contents/${encodePath(path)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw await toError(res);
    const body = (await res.json()) as { sha: string; content?: string; encoding?: string };
    return { sha: body.sha, text: body.content ? base64ToUtf8(body.content) : '' };
  }

  /** 创建或更新文件，返回新的 blob sha */
  async putFile(
    owner: string,
    repo: string,
    path: string,
    text: string,
    message: string,
    sha?: string,
  ): Promise<string> {
    const body: Record<string, string> = { message, content: utf8ToBase64(text) };
    if (sha) body.sha = sha;
    const res = await this.json<{ content: { sha: string } }>(
      `/repos/${owner}/${repo}/contents/${encodePath(path)}`,
      { method: 'PUT', body: JSON.stringify(body) },
    );
    return res.content.sha;
  }

  // ───────── Git Data API：一次提交写多个文件 ─────────

  /** 分支最新 commit sha；仓库为空（还没有任何提交）返回 null */
  async getBranchHead(owner: string, repo: string, branch: string): Promise<string | null> {
    const res = await this.req(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    if (res.status === 404 || res.status === 409) return null;
    if (!res.ok) throw await toError(res);
    return ((await res.json()) as { object: { sha: string } }).object.sha;
  }

  async getCommitTree(owner: string, repo: string, commitSha: string): Promise<string> {
    const c = await this.json<{ tree: { sha: string } }>(`/repos/${owner}/${repo}/git/commits/${commitSha}`);
    return c.tree.sha;
  }

  /** 基于 baseTree 新建 tree，entries 直接给文件内容（无需单独建 blob） */
  async createTree(
    owner: string,
    repo: string,
    baseTree: string,
    files: { path: string; content: string }[],
    deletions: string[] = [],
  ): Promise<string> {
    const body = {
      base_tree: baseTree,
      tree: [
        ...files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })),
        // sha 为 null 表示删除该文件
        ...deletions.map((path) => ({ path, mode: '100644', type: 'blob', sha: null })),
      ],
    };
    const t = await this.json<{ sha: string }>(`/repos/${owner}/${repo}/git/trees`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return t.sha;
  }

  async createCommit(owner: string, repo: string, message: string, tree: string, parent: string): Promise<string> {
    const c = await this.json<{ sha: string }>(`/repos/${owner}/${repo}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message, tree, parents: [parent] }),
    });
    return c.sha;
  }

  /** 快进更新分支；远端已有新提交（非快进）时抛 422 */
  async updateBranch(owner: string, repo: string, branch: string, sha: string): Promise<void> {
    await this.json(`/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha, force: false }),
    });
  }

  /** 两次提交之间变化的文件 */
  async compare(
    owner: string,
    repo: string,
    base: string,
    head: string,
  ): Promise<{ files: { filename: string; status: string }[]; truncated: boolean }> {
    const r = await this.json<{ files?: { filename: string; status: string }[] }>(
      `/repos/${owner}/${repo}/compare/${base}...${head}`,
    );
    const files = r.files ?? [];
    // compare 接口最多返回 300 个文件
    return { files, truncated: files.length >= 300 };
  }

  /** 读取某个提交下的文件原文；不存在返回 null */
  async getRawFile(owner: string, repo: string, path: string, ref: string): Promise<string | null> {
    const res = await this.req(
      `/repos/${owner}/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
      {},
      'application/vnd.github.raw+json',
    );
    if (res.status === 404) return null;
    if (!res.ok) throw await toError(res);
    return res.text();
  }

  // ───────── Star 与 README ─────────

  /** 当前用户的 Star 列表（一页最多 100 条），带 starred_at */
  async listStarred(page: number): Promise<{ items: { starred_at: string; repo: ApiRepo }[]; hasNext: boolean }> {
    const res = await this.req(
      `/user/starred?per_page=100&page=${page}&sort=created&direction=desc`,
      {},
      'application/vnd.github.star+json',
    );
    if (!res.ok) throw await toError(res);
    const items = (await res.json()) as { starred_at: string; repo: ApiRepo }[];
    const hasNext = /rel="next"/.test(res.headers.get('link') ?? '');
    return { items, hasNext };
  }

  /** Star / 取消 Star（需要令牌有 Starring: Read and write 权限） */
  /** 我名下的仓库（含 fork 标记；不含 parent，要单独 getRepo） */
  async listMyRepos(page: number): Promise<{ items: ApiRepo[]; hasNext: boolean }> {
    const res = await this.req(`/user/repos?affiliation=owner&sort=pushed&per_page=100&page=${page}`);
    if (!res.ok) throw await toError(res);
    const items = (await res.json()) as ApiRepo[];
    return { items, hasNext: /rel="next"/.test(res.headers.get('link') ?? '') };
  }

  /** 某个用户的公开仓库（任何令牌都能读，主令牌就够） */
  async listUserRepos(login: string, page: number): Promise<{ items: ApiRepo[]; hasNext: boolean }> {
    const res = await this.req(`/users/${encodeURIComponent(login)}/repos?type=owner&sort=pushed&per_page=100&page=${page}`);
    if (!res.ok) throw await toError(res);
    const items = (await res.json()) as ApiRepo[];
    return { items, hasNext: /rel="next"/.test(res.headers.get('link') ?? '') };
  }

  /** base...head 的提交数差（跨 fork：head / base 写成 owner:branch） */
  async compareCounts(fullName: string, base: string, head: string): Promise<{ ahead: number; behind: number }> {
    const c = await this.json<{ ahead_by: number; behind_by: number }>(
      `/repos/${fullName}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}?per_page=1`,
    );
    return { ahead: c.ahead_by, behind: c.behind_by };
  }

  /** 把上游的更新合并到 fork 的分支（需要 Contents 写权限）；有冲突时 GitHub 返回 409 */
  async mergeUpstream(fullName: string, branch: string): Promise<{ message: string }> {
    return this.json(`/repos/${fullName}/merge-upstream`, { method: 'POST', body: JSON.stringify({ branch }) });
  }

  async setStarred(fullName: string, starred: boolean): Promise<void> {
    const res = await this.req(`/user/starred/${fullName}`, { method: starred ? 'PUT' : 'DELETE', headers: { 'Content-Length': '0' } });
    if (!res.ok && res.status !== 304) throw await toError(res);
  }

  /** README 渲染后的 HTML（GitHub 已渲染，调用方仍需净化）；没有 README 返回 null */
  async getReadmeHtml(fullName: string): Promise<string | null> {
    const res = await this.req(`/repos/${fullName}/readme`, {}, 'application/vnd.github.html+json');
    if (res.status === 404) return null;
    if (!res.ok) throw await toError(res);
    return res.text();
  }

  /** README 原文（markdown） */
  async getReadmeRaw(fullName: string): Promise<string | null> {
    const res = await this.req(`/repos/${fullName}/readme`, {}, 'application/vnd.github.raw+json');
    if (res.status === 404) return null;
    if (!res.ok) throw await toError(res);
    return res.text();
  }

  /** 下载整个仓库的 zip；仓库为空返回 null */
  async downloadZip(owner: string, repo: string, ref = ''): Promise<Uint8Array | null> {
    const res = await this.req(`/repos/${owner}/${repo}/zipball${ref ? `/${encodeURIComponent(ref)}` : ''}`);
    if (res.status === 404 || res.status === 409) return null;
    if (!res.ok) throw await toError(res);
    return new Uint8Array(await res.arrayBuffer());
  }
}

async function toError(res: Response): Promise<GitHubError> {
  let msg = `${res.status} ${res.statusText}`;
  try {
    const body = (await res.json()) as { message?: string };
    if (body.message) msg = `${res.status} ${body.message}`;
  } catch {
    /* 非 JSON 响应 */
  }
  return new GitHubError(res.status, msg);
}
