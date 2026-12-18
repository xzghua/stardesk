import { GitHubClient } from '@/core/github-api';
import { errMsg } from '@/core/sync';

export interface Check {
  label: string;
  ok: boolean | null;
  detail: string;
}

export interface ConnectionResult {
  ok: boolean;
  login: string;
  owner: string;
  repo: string;
  checks: Check[];
}

/** 逐项检查令牌和私密仓库，给出可读的结果（不做任何写操作） */
export async function testConnection(token: string, repoInput: string): Promise<ConnectionResult> {
  const client = new GitHubClient(token.trim());
  const checks: Check[] = [];
  let login = '';
  try {
    login = (await client.getUser()).login;
    checks.push({ label: '令牌有效', ok: true, detail: `GitHub 账号 @${login}` });
  } catch (e) {
    checks.push({ label: '令牌有效', ok: false, detail: `令牌无效或已过期（${errMsg(e)}）` });
    return { ok: false, login, owner: '', repo: '', checks };
  }

  const [owner = '', repo = ''] = repoInput.includes('/') ? repoInput.trim().split('/') : [login, repoInput.trim()];
  try {
    const info = await client.getRepo(`${owner}/${repo}`);
    checks.push({ label: '能访问私密仓库', ok: true, detail: info.full_name });
    checks.push({
      label: '仓库是私密的',
      ok: info.private,
      detail: info.private ? '只有你自己能看到笔记' : '⚠️ 这是公开仓库，你的笔记所有人可见，建议改为 Private',
    });
    const canWrite = info.permissions ? !!info.permissions.push : null;
    checks.push({
      label: '可以写入仓库',
      ok: canWrite,
      detail: canWrite === false ? '令牌的 Contents 权限需要设为 Read and write' : 'Contents: Read and write',
    });
  } catch (e) {
    checks.push({ label: '能访问私密仓库', ok: false, detail: `访问不了 ${owner}/${repo}：请确认仓库已创建，且令牌授权了这个仓库（${errMsg(e)}）` });
    return { ok: false, login, owner, repo, checks };
  }

  try {
    await client.listStarred(1);
    checks.push({ label: '可以读取 Star 列表', ok: true, detail: '可以导入历史 Star' });
  } catch {
    checks.push({ label: '可以读取 Star 列表', ok: null, detail: '可选：Account permissions → Starring 设为 Read and write 后才能导入历史 Star、在插件里取消 Star' });
  }

  return { ok: checks.every((c) => c.ok !== false), login, owner, repo, checks };
}

/** GitHub 新建仓库页，预填名字和私密 */
export const newRepoUrl = (name: string) =>
  `https://github.com/new?name=${encodeURIComponent(name)}&visibility=private&description=${encodeURIComponent('StarDesk的私密存储（由浏览器插件自动维护）')}`;

/** 细粒度令牌创建页（尽量预填；GitHub 不支持的参数会被忽略，页面上仍需按说明勾选） */
export const newTokenUrl = () =>
  `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent('StarDesk')}&description=${encodeURIComponent('浏览器插件：读写笔记私密仓库、读取 Star 列表')}&contents=write&starring=write`;
