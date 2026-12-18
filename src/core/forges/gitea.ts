/**
 * Gitea / Forgejo / Codeberg（API v1）。
 * 认证：Authorization: token <令牌>
 * 写文件：POST /repos/{o}/{r}/contents（Gitea 1.20+、Forgejo 都支持），一次提交多个文件
 */
import { base64ToUtf8, utf8ToBase64 } from '../encoding';
import { ForgeError, encodePath, json, jsonOr404, request, type FileWrite, type ReqInit, type ForgeClient, type ForgeRepo } from './types';

interface ApiRepo {
  id: number;
  full_name: string;
  description: string;
  language: string;
  topics?: string[];
  stars_count: number;
  licenses?: string[];
  default_branch: string;
  archived: boolean;
  updated_at: string;
  fork: boolean;
  parent?: { full_name: string } | null;
  private: boolean;
}

const toRepo = (r: ApiRepo): ForgeRepo => ({
  id: r.id,
  fullName: r.full_name,
  description: r.description || null,
  language: r.language || null,
  topics: r.topics ?? [],
  stars: r.stars_count,
  license: r.licenses?.[0] ?? null,
  defaultBranch: r.default_branch || 'main',
  archived: r.archived,
  pushedAt: r.updated_at ?? null,
  fork: r.fork,
  parentFullName: r.parent?.full_name ?? null,
  private: r.private,
});

export class GiteaClient implements ForgeClient {
  /** api：如 https://codeberg.org/api/v1 */
  constructor(
    private api: string,
    private token: string,
  ) {}

  private req(path: string, init: ReqInit = {}) {
    const headers: Record<string, string> = { ...init.headers };
    if (this.token) headers.Authorization = `token ${this.token}`;
    return request(this.api + path, { ...init, headers });
  }

  async getUser() {
    return json<{ login: string }>(await this.req('/user'));
  }

  async getRepo(fullName: string): Promise<ForgeRepo> {
    const r = await jsonOr404<ApiRepo>(await this.req(`/repos/${fullName}`));
    if (!r) throw new ForgeError(404, `404 仓库不存在或无权访问：${fullName}`);
    return toRepo(r);
  }

  async getLatestTag(fullName: string) {
    return (await jsonOr404<{ tag_name: string }>(await this.req(`/repos/${fullName}/releases/latest`)))?.tag_name ?? null;
  }

  async listStarred(page: number) {
    const limit = 50;
    const res = await this.req(`/user/starred?page=${page}&limit=${limit}`);
    const list = await json<ApiRepo[]>(res);
    const more = res.headers.get('x-hasmore');
    return { items: list.map((r) => ({ starredAt: null, repo: toRepo(r) })), hasNext: more ? more === 'true' : list.length === limit };
  }

  async setStarred(fullName: string, starred: boolean) {
    const res = await this.req(`/user/starred/${fullName}`, { method: starred ? 'PUT' : 'DELETE' });
    if (res.status === 404) throw new ForgeError(404, `404 仓库不存在：${fullName}`);
  }

  async getReadmeRaw(fullName: string) {
    for (const name of ['README.md', 'readme.md', 'README', 'README.rst', 'README.txt']) {
      const res = await this.req(`/repos/${fullName}/raw/${encodePath(name)}`, { headers: { Accept: '*/*' } });
      if (res.ok) return res.text();
    }
    return null;
  }

  async renderMarkdown(fullName: string, text: string) {
    const res = await this.req('/markdown', {
      method: 'POST',
      body: JSON.stringify({ Text: text, Mode: 'gfm', Context: `/${fullName}`, Wiki: false }),
      headers: { Accept: 'text/html' },
    });
    return res.ok ? res.text() : null;
  }

  async getBranchSha(fullName: string, branch: string) {
    const b = await jsonOr404<{ commit: { id: string } }>(await this.req(`/repos/${fullName}/branches/${encodeURIComponent(branch)}`));
    return b?.commit.id ?? null;
  }

  async listTree(fullName: string, sha: string, dir: string) {
    const out = new Map<string, string>();
    for (let page = 1; page < 100; page++) {
      const t = await json<{ tree: { path: string; type: string; sha: string }[]; truncated: boolean; total_count?: number }>(
        await this.req(`/repos/${fullName}/git/trees/${sha}?recursive=true&per_page=1000&page=${page}`),
      );
      for (const e of t.tree) if (e.type === 'blob' && (!dir || e.path.startsWith(`${dir}/`))) out.set(e.path, e.sha);
      if (!t.truncated || !t.tree.length) break;
    }
    return out;
  }

  async readBlob(fullName: string, blobSha: string) {
    const b = await json<{ content: string }>(await this.req(`/repos/${fullName}/git/blobs/${blobSha}`));
    return base64ToUtf8(b.content);
  }

  async writeFiles(fullName: string, branch: string, files: FileWrite[], deletions: string[], existing: Map<string, string>, message: string) {
    const ops = [
      ...files.map((f) => {
        const sha = existing.get(f.path);
        return { operation: sha ? 'update' : 'create', path: f.path, content: utf8ToBase64(f.content), ...(sha ? { sha } : {}) };
      }),
      ...deletions.filter((p) => existing.has(p)).map((p) => ({ operation: 'delete', path: p, sha: existing.get(p) })),
    ];
    const res = await this.req(`/repos/${fullName}/contents`, {
      method: 'POST',
      body: JSON.stringify({ branch, message, files: ops }),
    });
    const body = await json<{ commit: { sha: string } }>(res);
    return body.commit.sha;
  }
}
