import { browser } from 'wxt/browser';
import type { Settings } from './model';

const KEY = 'settings';

export async function getSettings(): Promise<Settings | null> {
  const got = await browser.storage.local.get(KEY);
  const s = got[KEY] as Settings | undefined;
  return s && s.token && s.storeOwner && s.storeRepo ? s : null;
}

/** 只取令牌（可能还没配置私密仓库），用于采集公开仓库元数据 */
export async function getToken(): Promise<string> {
  const got = await browser.storage.local.get(KEY);
  return (got[KEY] as Settings | undefined)?.token ?? '';
}

export async function saveSettings(s: Settings): Promise<void> {
  await browser.storage.local.set({ [KEY]: s });
}
