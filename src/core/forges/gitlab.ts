/**
 * GitLab（gitlab.com 与自建实例，API v4）。
 * 认证：PRIVATE-TOKEN: <令牌>（个人访问令牌，scope 选 api；只读可选 read_api）
 * 项目路径可以有多级组：group/sub/project，接口里用 URL 编码后的完整路径当项目 ID
 * 写文件：POST /projects/:id/repository/commits，一次提交多个文件
 */
import { ForgeError, json, jsonOr404, request, type FileWrite, type ReqInit, type ForgeClient, type ForgeRepo } from './types';

interface ApiProject {
  id: number;
  path_with_namespace: string;
  description: string | null;
  topics?: string[];
  tag_list?: string[];
  star_count: number;
  license?: { key: string; nickname?: string | null; name: string } | null;
  default_branch?: string;
  archived: boolean;
  last_activity_at: string;
  forked_from_project?: { path_with_namespace: string } | null;
  visibility: string;
}

const pid = (fullName: string) => encodeURIComponent(fullName);

export class GitLabClient implements ForgeClient {
  /** api：如 https://gitlab.com/api/v4 */
  constructor(
    private api: string,
    private token: string,
  ) {}

  private req(path: string, init: ReqInit = {}) {
    const headers: Record<string, string> = { ...init.headers };
    if (this.token) headers['PRIVATE-TOKEN'] = this.token;
    return request(this.api + path, { ...init, headers });
  }

  private toRepo(p: ApiProject, language: string | null = null): ForgeRepo {
    return {
      id: p.id,
      fullName: p.path_with_namespace,
      description: p.description || null,
      language,
      topics: p.topics ?? p.tag_list ?? [],
      stars: p.star_count,
      license: p.license ? (p.license.nickname ?? p.license.key.toUpperCase()) : null,
      defaultBranch: p.default_branch || 'main',
      archived: !!p.archived,
      pushedAt: p.last_activity_at ?? null,
      fork: !!p.forked_from_project,
      parentFullName: p.forked_from_project?.path_with_namespace ?? null,
      private: p.visibility !== 'public',
    };
  }

  async getUser() {
    const u = await json<{ username: string }>(await this.req('/user'));
    return { login: u.username };
  }

  async getRepo(fullName: string): Promise<ForgeRepo> {
    const p = await jsonOr404<ApiProject>(await this.req(`/projects/${pid(fullName)}?license=true`));
    if (!p) throw new ForgeError(404, `404 项目不存在或无权访问：${fullName}`);
    // 主要语言：/languages 返回 { Go: 80.1, Shell: 10.2 }
    const langs = await this.req(`/projects/${p.id}/languages`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, number>>) : {}))
      .catch(() => ({}) as Record<string, number>);
    const top = Object.entries(langs).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return this.toRepo(p, top);
  }

  async getLatestTag(fullName: string) {
    const list = await jsonOr404<{ tag_name: string }[]>(await this.req(`/projects/${pid(fullName)}/releases?per_page=1`));
    return list?.[0]?.tag_name ?? null;
  }

  async listStarred(page: number) {
    const res = await this.req(`/projects?starred=true&per_page=100&page=${page}&order_by=id&sort=desc`);
    const list = await json<ApiProject[]>(res);
    const next = res.headers.get('x-next-page');
    return { items: list.map((p) => ({ starredAt: null, repo: this.toRepo(p) })), hasNext: next ? next !== '' : list.length === 100 };
  }

  async setStarred(fullName: string, starred: boolean) {
    // 已经是目标状态时返回 304
    const res = await this.req(`/projects/${pid(fullName)}/${starred ? 'star' : 'unstar'}`, { method: 'POST' });
    if (res.status === 404) throw new ForgeError(404, `404 项目不存在：${fullName}`);
  }

  async getReadmeRaw(fullName: string) {
    for (const name of ['README.md', 'readme.md', 'README', 'README.rst']) {
      const res = await this.req(`/projects/${pid(fullName)}/repository/files/${encodeURIComponent(name)}/raw?ref=HEAD`, {
        headers: { Accept: '*/*' },
      });
      if (res.ok) return res.text();
    }
    return null;
  }

  async renderMarkdown(fullName: string, text: string) {
    const res = await this.req('/markdown', { method: 'POST', body: JSON.stringify({ text, gfm: true, project: fullName }) });
    if (!res.ok) return null;
    return ((await res.json()) as { html?: string }).html ?? null;
  }

  async getBranchSha(fullName: string, branch: string) {
    const b = await jsonOr404<{ commit: { id: string } }>(
      await this.req(`/projects/${pid(fullName)}/repository/branches/${encodeURIComponent(branch)}`),
    );
    return b?.commit.id ?? null;
  }

  async listTree(fullName: string, sha: string, dir: string) {
    const out = new Map<string, string>();
    let url: string | null =
      `/projects/${pid(fullName)}/repository/tree?recursive=true&per_page=100&pagination=keyset&ref=${sha}` +
      (dir ? `&path=${encodeURIComponent(dir)}` : '');
    for (let i = 0; url && i < 500; i++) {
      const res = await this.req(url);
      if (res.status === 404) break; // 目录还不存在
      for (const e of await json<{ path: string; type: string; id: string }[]>(res)) if (e.type === 'blob') out.set(e.path, e.id);
      // Link: <https://host/api/v4/projects/1/repository/tree?...>; rel="next"
      const next = res.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
      url = next ? next.slice(next.indexOf('/projects/')) : null;
    }
    return out;
  }

  async readBlob(fullName: string, blobSha: string) {
    const res = await this.req(`/projects/${pid(fullName)}/repository/blobs/${blobSha}/raw`, { headers: { Accept: '*/*' } });
    if (!res.ok) throw new ForgeError(res.status, `${res.status} 读取文件失败`);
    return res.text();
  }

  async writeFiles(fullName: string, branch: string, files: FileWrite[], deletions: string[], existing: Map<string, string>, message: string) {
    const actions = [
      ...files.map((f) => ({ action: existing.has(f.path) ? 'update' : 'create', file_path: f.path, content: f.content })),
      ...deletions.filter((p) => existing.has(p)).map((p) => ({ action: 'delete', file_path: p })),
    ];
    const c = await json<{ id: string }>(
      await this.req(`/projects/${pid(fullName)}/repository/commits`, {
        method: 'POST',
        body: JSON.stringify({ branch, commit_message: message, actions }),
      }),
    );
    return c.id;
  }
}
