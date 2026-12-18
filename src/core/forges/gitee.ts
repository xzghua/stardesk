/**
 * Gitee（码云，API v5）。
 * 认证：access_token 参数（Gitee 文档的标准方式）。私人令牌在 设置 → 私人令牌 生成，勾选 projects、user_info。
 * 写文件：Gitee 没有一次写多个文件的接口，只能逐个文件提交（每个文件一个 commit）。
 */
import { base64ToUtf8, utf8ToBase64 } from '../encoding';
import { ForgeError, encodePath, json, jsonOr404, request, type FileWrite, type ForgeClient, type ForgeRepo } from './types';

interface ApiRepo {
  id: number;
  full_name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  license: string | null;
  default_branch: string | null;
  pushed_at: string | null;
  fork: boolean;
  parent?: { full_name: string } | null;
  private: boolean;
  project_labels?: { name: string }[];
  status?: string;
  /** /user/starred 返回的 Star 时间（字段名以实际返回为准，两种都兼容） */
  starred_at?: string;
  stared_at?: string;
}

const toRepo = (r: ApiRepo): ForgeRepo => ({
  id: r.id,
  fullName: r.full_name,
  description: r.description || null,
  language: r.language || null,
  topics: (r.project_labels ?? []).map((l) => l.name),
  stars: r.stargazers_count,
  license: r.license || null,
  defaultBranch: r.default_branch || 'master',
  archived: r.status === '关闭' || r.status === 'closed',
  pushedAt: r.pushed_at,
  fork: r.fork,
  parentFullName: r.parent?.full_name ?? null,
  private: r.private,
});

export class GiteeClient implements ForgeClient {
  constructor(
    private api: string,
    private token: string,
  ) {}

  private url(path: string, params: Record<string, string> = {}) {
    const q = new URLSearchParams(params);
    if (this.token) q.set('access_token', this.token);
    const qs = q.toString();
    return `${this.api}${path}${qs ? (path.includes('?') ? '&' : '?') + qs : ''}`;
  }

  private get(path: string, params?: Record<string, string>) {
    return request(this.url(path, params));
  }

  /** 写操作把令牌放在 body 里 */
  private send(method: string, path: string, body: Record<string, unknown> = {}) {
    return request(`${this.api}${path}`, {
      method,
      body: JSON.stringify(this.token ? { ...body, access_token: this.token } : body),
    });
  }

  async getUser() {
    return json<{ login: string }>(await this.get('/user'));
  }

  async getRepo(fullName: string): Promise<ForgeRepo> {
    const r = await jsonOr404<ApiRepo>(await this.get(`/repos/${fullName}`));
    if (!r) throw new ForgeError(404, `404 仓库不存在或无权访问：${fullName}`);
    return toRepo(r);
  }

  async getLatestTag(fullName: string) {
    const r = await jsonOr404<{ tag_name: string } | null>(await this.get(`/repos/${fullName}/releases/latest`));
    return r?.tag_name ?? null;
  }

  async listStarred(page: number) {
    const per = 100;
    const list = await json<ApiRepo[]>(await this.get('/user/starred', { page: String(page), per_page: String(per), sort: 'created' }));
    return {
      items: list.map((r) => ({ starredAt: r.starred_at ?? r.stared_at ?? null, repo: toRepo(r) })),
      hasNext: list.length === per,
    };
  }

  async setStarred(fullName: string, starred: boolean) {
    const res = starred
      ? await this.send('PUT', `/user/starred/${fullName}`)
      : await request(this.url(`/user/starred/${fullName}`), { method: 'DELETE' });
    if (res.status === 404) throw new ForgeError(404, `404 仓库不存在：${fullName}`);
  }

  async getReadmeRaw(fullName: string) {
    const r = await jsonOr404<{ content?: string; encoding?: string }>(await this.get(`/repos/${fullName}/readme`));
    return r?.content ? base64ToUtf8(r.content) : null;
  }

  async renderMarkdown(_fullName: string, text: string) {
    const res = await this.send('POST', '/markdown', { text });
    return res.ok ? res.text() : null;
  }

  async getBranchSha(fullName: string, branch: string) {
    const b = await jsonOr404<{ commit: { sha: string } }>(await this.get(`/repos/${fullName}/branches/${encodeURIComponent(branch)}`));
    return b?.commit?.sha ?? null;
  }

  async listTree(fullName: string, sha: string, dir: string) {
    const t = await jsonOr404<{ tree: { path: string; type: string; sha: string }[] }>(
      await this.get(`/repos/${fullName}/git/trees/${sha}`, { recursive: '1' }),
    );
    const out = new Map<string, string>();
    for (const e of t?.tree ?? []) if (e.type === 'blob' && (!dir || e.path.startsWith(`${dir}/`))) out.set(e.path, e.sha);
    return out;
  }

  async readBlob(fullName: string, blobSha: string) {
    const b = await json<{ content: string }>(await this.get(`/repos/${fullName}/git/blobs/${blobSha}`));
    return base64ToUtf8(b.content);
  }

  async writeFiles(fullName: string, branch: string, files: FileWrite[], deletions: string[], existing: Map<string, string>, message: string) {
    let head = '';
    const take = async (res: Response) => {
      const body = await json<{ commit?: { sha: string } }>(res);
      if (body.commit?.sha) head = body.commit.sha;
    };
    for (const f of files) {
      const sha = existing.get(f.path);
      const body = { content: utf8ToBase64(f.content), message, branch, ...(sha ? { sha } : {}) };
      await take(await this.send(sha ? 'PUT' : 'POST', `/repos/${fullName}/contents/${encodePath(f.path)}`, body));
    }
    for (const p of deletions) {
      const sha = existing.get(p);
      if (!sha) continue;
      await take(
        await request(this.url(`/repos/${fullName}/contents/${encodePath(p)}`, { sha, message, branch }), { method: 'DELETE' }),
      );
    }
    return head || ((await this.getBranchSha(fullName, branch)) ?? '');
  }
}
