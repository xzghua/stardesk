import type { Account } from '../accounts';
import { GiteaClient } from './gitea';
import { GiteeClient } from './gitee';
import { GitLabClient } from './gitlab';
import type { ForgeClient } from './types';

export * from './types';

/** GitHub 以外平台的 API 客户端；GitHub 返回 null（用 GitHubClient） */
export function createForgeClient(account: Pick<Account, 'kind' | 'api' | 'token'>): ForgeClient | null {
  switch (account.kind) {
    case 'gitee':
      return new GiteeClient(account.api, account.token);
    case 'gitlab':
      return new GitLabClient(account.api, account.token);
    case 'gitea':
      return new GiteaClient(account.api, account.token);
    default:
      return null;
  }
}
