/**
 * Gitee / GitLab / Gitea 页面脚本的动态注册。
 *
 * 这些平台的网址是用户添加的（自建 GitLab 可以是任何域名），所以不能写死在 manifest 里：
 * 用户添加平台时申请该网址的权限，这里按「已配置 + 已授权」的网址注册 content-scripts/forge.js。
 */
import { browser } from 'wxt/browser';
import { getConfig } from './settings';

const PREFIX = 'forge:';
const SCRIPT = 'content-scripts/forge.js';

/** 平台网页地址 → 权限 / 注入用的匹配模式，如 https://git.company.com/* */
export function originPattern(web: string): string | null {
  try {
    const u = new URL(web);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return `${u.protocol}//${u.host}/*`;
  } catch {
    return null;
  }
}

export async function syncForgeScripts(): Promise<void> {
  if (!browser.scripting?.registerContentScripts) return;
  const cfg = await getConfig();
  const want = new Map<string, string>();
  for (const a of cfg.accounts) {
    if (a.kind === 'github') continue;
    const pattern = originPattern(a.web);
    if (!pattern) continue;
    if (await browser.permissions.contains({ origins: [pattern] }).catch(() => false)) want.set(PREFIX + pattern, pattern);
  }

  const existing = await browser.scripting.getRegisteredContentScripts();
  const stale = existing.filter((s) => s.id.startsWith(PREFIX) && !want.has(s.id)).map((s) => s.id);
  if (stale.length) await browser.scripting.unregisterContentScripts({ ids: stale });

  const have = new Set(existing.map((s) => s.id));
  const add = [...want].filter(([id]) => !have.has(id));
  if (add.length) {
    await browser.scripting.registerContentScripts(
      add.map(([id, pattern]) => ({ id, matches: [pattern], js: [SCRIPT], runAt: 'document_idle' as const, persistAcrossSessions: true })),
    );
  }
}
