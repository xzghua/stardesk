/**
 * 平台账号与存储位置。
 *
 *   Account（收藏来源）：在哪个平台上 Star，用哪个令牌读写这个平台
 *   Store（存储位置）：笔记存在哪里 —— 某个平台上的一个仓库，或者只存本机
 *   映射：每个 Account 通过 storeId 选择存到哪个 Store
 *
 * 例：GitHub、Gitee → GitHub 上的 my-github-stars；公司 GitLab → 公司 GitLab 上的 zhangsan/my-stars。
 */
import { DEFAULT_PLATFORM, type PlatformKind, type Settings } from './model';

export const LOCAL_STORE_ID = 'local';

export interface Account {
  /** 平台 ID：'github'、'gitee'、'gitlab'、'gitlab@git.company.com'、'gitea@codeberg.org'… */
  id: string;
  kind: PlatformKind;
  /** 显示名，如「公司 GitLab」 */
  label: string;
  /** 网页地址，如 https://github.com、https://git.company.com */
  web: string;
  /** API 地址，如 https://api.github.com、https://git.company.com/api/v4 */
  api: string;
  token: string;
  login?: string;
  /** 这个平台的笔记存到哪个存储位置（Store.id 或 LOCAL_STORE_ID） */
  storeId: string;
  /**
   * Fork 管理用的单独令牌（目前只有 GitHub）：需要能读到自己的全部仓库，
   * 主令牌只授权了笔记仓库，所以分开授权，主令牌权限保持最小。
   */
  forkToken?: string;
  /** Fork 令牌有 Contents 写权限：可以在插件里一键同步上游；否则跳转网页操作 */
  forkWrite?: boolean;
}

export interface RemoteStore {
  id: string;
  kind: PlatformKind;
  /** 用哪个账号的令牌读写这个仓库 */
  accountId: string;
  /** 仓库路径：owner/name（GitLab 可以是 group/sub/name） */
  repo: string;
  branch?: string;
  label: string;
}

export interface LocalStore {
  id: typeof LOCAL_STORE_ID;
  kind: 'local';
  label: string;
}

export type Store = RemoteStore | LocalStore;

export interface AccountsConfig {
  version: 1;
  accounts: Account[];
  stores: RemoteStore[];
}

export const LOCAL_STORE: LocalStore = { id: LOCAL_STORE_ID, kind: 'local', label: '只存本机' };

export const EMPTY_CONFIG: AccountsConfig = { version: 1, accounts: [], stores: [] };

/** 各平台默认地址 */
export const PLATFORM_DEFAULTS: Record<PlatformKind, { web: string; api: (web: string) => string; label: string }> = {
  github: { web: 'https://github.com', api: (w) => (w === 'https://github.com' ? 'https://api.github.com' : `${w}/api/v3`), label: 'GitHub' },
  gitee: { web: 'https://gitee.com', api: () => 'https://gitee.com/api/v5', label: 'Gitee' },
  gitlab: { web: 'https://gitlab.com', api: (w) => `${w}/api/v4`, label: 'GitLab' },
  gitea: { web: 'https://codeberg.org', api: (w) => `${w}/api/v1`, label: 'Gitea' },
};

/** 由平台类型和网页地址生成平台 ID：默认地址用类型本身，自建实例带上域名 */
export function platformId(kind: PlatformKind, web: string): string {
  const host = new URL(web).host.toLowerCase();
  const defaultHost = new URL(PLATFORM_DEFAULTS[kind].web).host;
  return host === defaultHost && kind !== 'gitea' ? kind : `${kind}@${host}`;
}

/** 旧版（只有 GitHub）的设置 → 新的账号 / 存储位置配置 */
export function legacyToConfig(s: Settings | null | undefined): AccountsConfig {
  if (!s?.token) return { ...EMPTY_CONFIG };
  const hasStore = !!(s.storeOwner && s.storeRepo);
  const storeId = 'github-main';
  return {
    version: 1,
    accounts: [
      {
        id: DEFAULT_PLATFORM,
        kind: 'github',
        label: 'GitHub',
        web: 'https://github.com',
        api: 'https://api.github.com',
        token: s.token,
        login: s.storeOwner || undefined,
        storeId: hasStore ? storeId : LOCAL_STORE_ID,
      },
    ],
    stores: hasStore ? [{ id: storeId, kind: 'github', accountId: DEFAULT_PLATFORM, repo: `${s.storeOwner}/${s.storeRepo}`, label: s.storeRepo }] : [],
  };
}

/** 平台 ID 对应的存储位置；没有账号或映射到本机时返回本机 */
export function storeForPlatform(config: AccountsConfig, platform: string): Store {
  const account = config.accounts.find((a) => a.id === platform);
  if (!account || account.storeId === LOCAL_STORE_ID) return LOCAL_STORE;
  return config.stores.find((s) => s.id === account.storeId) ?? LOCAL_STORE;
}

/** 存储位置的账号（读写这个仓库用的令牌） */
export function storeAccount(config: AccountsConfig, store: RemoteStore): Account | undefined {
  return config.accounts.find((a) => a.id === store.accountId);
}

/** 映射到这个存储位置的所有平台 ID */
export function platformsOfStore(config: AccountsConfig, storeId: string): string[] {
  return config.accounts.filter((a) => a.storeId === storeId).map((a) => a.id);
}
