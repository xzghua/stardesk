/**
 * Fork 管理（GitHub）：列出我名下的 fork，和上游对比领先 / 落后多少提交，分组展示。
 *
 * 公开的 Fork：直接用主令牌（公开仓库任何令牌都能读），不用额外授权。
 * 私有 Fork / 一键同步上游：需要单独的 Fork 令牌 —— GitHub 细粒度令牌的仓库权限对选中的仓库一视同仁，
 * 如果把主令牌放大到「全部仓库」，它就能改你所有仓库，所以分开。
 */
import { GitHubClient } from './github-api';

export interface ForkInfo {
  fullName: string;
  branch: string;
  private: boolean;
  pushedAt: string | null;
  parent: { fullName: string; branch: string; archived: boolean; stars: number; description: string | null } | null;
  /** fork 有、上游没有的提交数（自己的改动） */
  ahead: number | null;
  /** 上游有、fork 没有的提交数 */
  behind: number | null;
  error?: string;
}

export interface ForkScan {
  scannedAt: string;
  login: string;
  /** public：只扫了公开的 Fork（用主令牌）；all：含私有（用 Fork 令牌） */
  scope?: 'public' | 'all';
  items: ForkInfo[];
}

export type ForkGroup = 'changed' | 'behind' | 'untouched' | 'upstream_archived' | 'unknown';

export const FORK_GROUPS: { id: ForkGroup; title: string; hint: string }[] = [
  { id: 'changed', title: '有自己的改动', hint: '在 fork 里提交过代码，值得留着' },
  { id: 'behind', title: '落后上游', hint: '没有自己的改动，上游有更新：可以同步一下' },
  { id: 'untouched', title: '从未修改', hint: '和上游一模一样：如果只是当时想看看，可以考虑删除' },
  { id: 'upstream_archived', title: '上游已归档', hint: '原项目不再维护' },
  { id: 'unknown', title: '无法对比', hint: '上游被删除、改为私有，或分支不一致' },
];

export function groupOf(f: ForkInfo): ForkGroup {
  if (!f.parent || f.ahead === null || f.behind === null) return 'unknown';
  if (f.parent.archived) return 'upstream_archived';
  if (f.ahead > 0) return 'changed';
  if (f.behind > 0) return 'behind';
  return 'untouched';
}

/** 扫描我名下的全部 fork（每个 fork 2 个请求：仓库详情 + 对比） */
export async function scanForks(
  token: string,
  scope: 'public' | 'all',
  onProgress?: (done: number, total: number) => void,
): Promise<ForkScan> {
  const client = new GitHubClient(token);
  const { login } = await client.getUser();
  const forks: { full_name: string; default_branch: string; private: boolean; pushed_at: string | null }[] = [];
  for (let page = 1; page < 50; page++) {
    const { items, hasNext } = scope === 'all' ? await client.listMyRepos(page) : await client.listUserRepos(login, page);
    forks.push(...items.filter((r) => r.fork));
    if (!hasNext) break;
  }

  const items: ForkInfo[] = [];
  let done = 0;
  onProgress?.(0, forks.length);
  // 小并发，避免触发二级限流
  for (let i = 0; i < forks.length; i += 4) {
    const batch = forks.slice(i, i + 4);
    items.push(
      ...(await Promise.all(
        batch.map(async (f): Promise<ForkInfo> => {
          const base: ForkInfo = { fullName: f.full_name, branch: f.default_branch, private: f.private, pushedAt: f.pushed_at, parent: null, ahead: null, behind: null };
          try {
            const repo = await client.getRepo(f.full_name);
            const p = repo.parent;
            if (!p) return base;
            const info: ForkInfo = {
              ...base,
              parent: { fullName: p.full_name, branch: p.default_branch, archived: p.archived, stars: p.stargazers_count, description: p.description },
            };
            // base = 上游默认分支，head = fork 的默认分支
            const [parentOwner] = p.full_name.split('/');
            const c = await client.compareCounts(f.full_name, `${parentOwner}:${p.default_branch}`, f.default_branch);
            return { ...info, ahead: c.ahead, behind: c.behind };
          } catch (e) {
            return { ...base, error: e instanceof Error ? e.message : String(e) };
          } finally {
            onProgress?.(++done, forks.length);
          }
        }),
      )),
    );
  }
  return { scannedAt: new Date().toISOString(), login, scope, items };
}

/** GitHub 网页上同步 fork 的位置（fork 首页有「Sync fork」按钮） */
export const syncForkPageUrl = (f: ForkInfo) => `https://github.com/${f.fullName}`;

/** 对比页：上游比 fork 多了什么 */
export const compareUrl = (f: ForkInfo) =>
  f.parent ? `https://github.com/${f.fullName}/compare/${f.branch}...${f.parent.fullName.split('/')[0]}:${f.parent.branch}` : `https://github.com/${f.fullName}`;

/** 删除仓库在设置页最下面（插件不直接删除） */
export const repoSettingsUrl = (f: ForkInfo) => `https://github.com/${f.fullName}/settings`;

/** fork 令牌创建页（预填只读权限；所有仓库需要在页面上手动选 All repositories） */
export const forkTokenUrl = (write: boolean) =>
  `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent('StarDesk Fork')}&description=${encodeURIComponent('StarDesk：查看我的 Fork 和上游的差异')}&contents=${write ? 'write' : 'read'}&metadata=read`;
