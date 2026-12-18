import DOMPurify from 'dompurify';
import { PLATFORM_DEFAULTS } from '@/core/accounts';
import { createForgeClient } from '@/core/forges';
import { GitHubClient } from '@/core/github-api';
import { DEFAULT_PLATFORM, platformKind, platformWeb, qualifiedName } from '@/core/model';
import { getConfig, getToken } from '@/core/settings';

const cache = new Map<string, string>();

interface Bases {
  /** 相对路径图片 */
  raw: string;
  /** 相对路径链接 */
  blob: string;
  /** 站内绝对路径（/xxx） */
  web: string;
}

function basesFor(fullName: string, platform: string, branch: string): Bases {
  const web = platformWeb(platform);
  const repo = `${web}/${fullName}`;
  switch (platformKind(platform)) {
    case 'gitlab':
      return { raw: `${repo}/-/raw/${branch}/`, blob: `${repo}/-/blob/${branch}/`, web };
    case 'gitea':
      return { raw: `${repo}/raw/branch/${branch}/`, blob: `${repo}/src/branch/${branch}/`, web };
    case 'gitee':
      return { raw: `${repo}/raw/${branch}/`, blob: `${repo}/blob/${branch}/`, web };
    default:
      return { raw: `https://raw.githubusercontent.com/${fullName}/HEAD/`, blob: `${repo}/blob/HEAD/`, web };
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 取 README 的 HTML（GitHub 直接要渲染好的；其他平台取原文后用平台接口渲染） */
async function fetchHtml(fullName: string, platform: string): Promise<string | null> {
  if (platform === DEFAULT_PLATFORM) return new GitHubClient(await getToken()).getReadmeHtml(fullName);
  const kind = platformKind(platform);
  const acc = (await getConfig()).accounts.find((a) => a.id === platform);
  const client = createForgeClient(acc ?? { kind, api: PLATFORM_DEFAULTS[kind].api(platformWeb(platform)), token: '' });
  if (!client) return null;
  const raw = await client.getReadmeRaw(fullName);
  if (raw === null) return null;
  const html = await client.renderMarkdown(fullName, raw).catch(() => null);
  return html ?? `<pre style="white-space:pre-wrap">${escapeHtml(raw)}</pre>`;
}

/**
 * README HTML，净化后返回。相对路径的图片 / 链接改写为指向仓库的绝对地址。
 */
export async function loadReadme(fullName: string, platform: string = DEFAULT_PLATFORM, branch = 'HEAD'): Promise<string | null> {
  const key = qualifiedName({ fullName, platform });
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const raw = await fetchHtml(fullName, platform);
  if (raw === null) return null;

  const b = basesFor(fullName, platform, branch);
  const clean = DOMPurify.sanitize(raw, {
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'],
    FORBID_ATTR: ['style'],
  });
  const doc = new DOMParser().parseFromString(`<div>${clean}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  const isRelative = (u: string) => !!u && !/^(?:[a-z]+:|\/\/|#|data:)/i.test(u);
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? '';
    if (isRelative(src)) img.setAttribute('src', src.startsWith('/') ? b.web + src : b.raw + src.replace(/^\.?\//, ''));
    img.setAttribute('loading', 'lazy');
  }
  for (const a of root.querySelectorAll('a')) {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) continue;
    if (href.startsWith('/')) a.setAttribute('href', b.web + href);
    else if (isRelative(href)) a.setAttribute('href', b.blob + href.replace(/^\.?\//, ''));
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  }
  const html = root.innerHTML;
  cache.set(key, html);
  return html;
}
