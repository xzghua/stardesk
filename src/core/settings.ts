/**
 * 配置读写。
 *
 * v0.4 起配置是「平台账号 + 存储位置」（见 accounts.ts），存在 storage.local['accounts']。
 * 旧版只有一份 GitHub 设置（storage.local['settings']），第一次读取时自动迁移；旧键保留不删，方便回退版本。
 * getSettings / getToken / saveSettings 是给 GitHub 相关旧代码用的兼容接口。
 */
import { browser } from 'wxt/browser';
import {
  EMPTY_CONFIG,
  LOCAL_STORE_ID,
  legacyToConfig,
  type Account,
  type AccountsConfig,
  type RemoteStore,
} from './accounts';
import { DEFAULT_PLATFORM, type Settings } from './model';

const LEGACY_KEY = 'settings';
const KEY = 'accounts';

export async function getConfig(): Promise<AccountsConfig> {
  const got = await browser.storage.local.get([KEY, LEGACY_KEY]);
  const cfg = got[KEY] as AccountsConfig | undefined;
  if (cfg?.version === 1) return cfg;
  const migrated = legacyToConfig(got[LEGACY_KEY] as Settings | undefined);
  if (migrated.accounts.length) await browser.storage.local.set({ [KEY]: migrated });
  return migrated.accounts.length ? migrated : { ...EMPTY_CONFIG, accounts: [], stores: [] };
}

export async function saveConfig(cfg: AccountsConfig): Promise<void> {
  await browser.storage.local.set({ [KEY]: cfg });
}

export const githubAccount = (cfg: AccountsConfig): Account | undefined => cfg.accounts.find((a) => a.id === DEFAULT_PLATFORM);

/** GitHub 账号当前映射到的 GitHub 笔记仓库（旧版的「令牌 + 笔记仓库」） */
function githubStore(cfg: AccountsConfig): RemoteStore | undefined {
  const acc = githubAccount(cfg);
  const store = acc && cfg.stores.find((s) => s.id === acc.storeId);
  return store?.kind === 'github' ? store : undefined;
}

/** 兼容接口：GitHub 令牌 + GitHub 笔记仓库；没配全返回 null */
export async function getSettings(): Promise<Settings | null> {
  const cfg = await getConfig();
  const acc = githubAccount(cfg);
  const store = githubStore(cfg);
  if (!acc?.token || !store) return null;
  const [storeOwner = '', storeRepo = ''] = store.repo.split('/');
  return { token: acc.token, storeOwner, storeRepo };
}

/** GitHub 令牌（可能还没配置笔记仓库），用于采集公开仓库元数据 */
export async function getToken(): Promise<string> {
  return githubAccount(await getConfig())?.token ?? '';
}

/** 兼容接口：保存 GitHub 令牌和 GitHub 笔记仓库，其他平台的配置不动 */
export async function saveSettings(s: Settings): Promise<void> {
  const cfg = await getConfig();
  const repo = s.storeOwner && s.storeRepo ? `${s.storeOwner}/${s.storeRepo}` : '';
  let stores = cfg.stores;
  let storeId = LOCAL_STORE_ID;
  if (repo) {
    const existing = stores.find((x) => x.kind === 'github' && x.repo.toLowerCase() === repo.toLowerCase());
    if (existing) storeId = existing.id;
    else {
      storeId = stores.some((x) => x.id === 'github-main') ? `github-${Date.now().toString(36)}` : 'github-main';
      stores = [...stores, { id: storeId, kind: 'github', accountId: DEFAULT_PLATFORM, repo, label: s.storeRepo }];
    }
  }
  const prev = githubAccount(cfg);
  const acc: Account = {
    id: DEFAULT_PLATFORM,
    kind: 'github',
    label: 'GitHub',
    web: 'https://github.com',
    api: 'https://api.github.com',
    ...prev,
    token: s.token,
    login: s.storeOwner || prev?.login,
    storeId,
  };
  await saveConfig({ ...cfg, stores, accounts: [acc, ...cfg.accounts.filter((a) => a.id !== DEFAULT_PLATFORM)] });
}
