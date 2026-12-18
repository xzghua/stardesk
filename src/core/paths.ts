/**
 * GitHub 路径解析。纯函数，不依赖浏览器 API，便于单元测试。
 */

/** github.com 下不是用户/组织名的一级路径 */
const RESERVED_OWNERS = new Set(
  [
    'about', 'account', 'apps', 'codespaces', 'collections', 'contact', 'copilot',
    'customer-stories', 'dashboard', 'discussions', 'enterprise', 'events', 'explore',
    'features', 'gist', 'github-copilot', 'issues', 'join', 'login', 'logout',
    'marketplace', 'models', 'new', 'notifications', 'orgs', 'organizations',
    'pricing', 'pulls', 'readme', 'repos', 'resources', 'search', 'security',
    'settings', 'site', 'solutions', 'sponsors', 'stars', 'team', 'teams', 'topics',
    'trending', 'users', 'watching', '_private',
  ].map((s) => s.toLowerCase()),
);

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

export interface RepoPath {
  owner: string;
  repo: string;
  fullName: string;
  /** owner/repo 之后的路径段 */
  rest: string[];
}

export function parseRepoPath(pathname: string): RepoPath | null {
  const segs = pathname.split('/').filter(Boolean);
  if (segs.length < 2) return null;
  const [owner = '', repo = '', ...rest] = segs;
  if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo)) return null;
  if (repo === '.' || repo === '..') return null;
  return { owner, repo, fullName: `${owner}/${repo}`, rest };
}

export interface StarRequest {
  fullName: string;
  action: 'star' | 'unstar';
}

/** 解析 POST https://github.com/{owner}/{repo}/star|unstar */
export function parseStarRequest(url: string): StarRequest | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== 'github.com') return null;
  const segs = u.pathname.split('/').filter(Boolean);
  if (segs.length !== 3) return null;
  const action = segs[2];
  if (action !== 'star' && action !== 'unstar') return null;
  const p = parseRepoPath(`/${segs[0]}/${segs[1]}`);
  if (!p) return null;
  return { fullName: p.fullName, action };
}

/** 是否是 /{owner}/{repo}/fork 页面 */
export function isForkPage(pathname: string): RepoPath | null {
  const p = parseRepoPath(pathname);
  return p && p.rest.length === 1 && p.rest[0] === 'fork' ? p : null;
}

/** 笔记仓库中 GitHub 记录的文件路径。GitHub 的 owner 不允许包含下划线，所以 "__" 分隔无歧义。 */
export function repoFilePath(fullName: string): string {
  const [owner, repo] = fullName.split('/');
  return `repos/${owner}__${repo}.json`;
}

/**
 * 任意平台记录的文件路径：
 * - GitHub：repos/owner__repo.json（和旧版一致）
 * - 其他平台：repos/<平台 ID>/group__sub__project.json（GitLab 支持多级分组）
 */
export function recordFilePath(rec: { platform?: string; fullName: string }): string {
  const platform = rec.platform ?? 'github';
  if (platform === 'github') return repoFilePath(rec.fullName);
  const safePlatform = platform.toLowerCase().replace(/[^a-z0-9@._-]/g, '_');
  return `repos/${safePlatform}/${rec.fullName.split('/').join('__')}.json`;
}

/** 是否是记录文件（repos/*.json 或 repos/<平台>/*.json） */
export function isRecordFilePath(path: string): boolean {
  return /^repos\/(?:[^/]+\/)?[^/]+\.json$/.test(path);
}

export function fullNameFromFilePath(path: string): string | null {
  const m = /^repos\/([A-Za-z0-9-]+)__(.+)\.json$/.exec(path);
  return m ? `${m[1]}/${m[2]}` : null;
}
