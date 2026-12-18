import DOMPurify from 'dompurify';
import { GitHubClient } from '@/core/github-api';
import { getToken } from '@/core/settings';

const cache = new Map<string, string>();

/**
 * 取 GitHub 渲染好的 README HTML，净化后返回。
 * 相对路径的图片 / 链接改写为指向仓库的绝对地址。
 */
export async function loadReadme(fullName: string): Promise<string | null> {
  const hit = cache.get(fullName);
  if (hit !== undefined) return hit;
  const raw = await new GitHubClient(await getToken()).getReadmeHtml(fullName);
  if (raw === null) return null;

  const clean = DOMPurify.sanitize(raw, {
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'],
    FORBID_ATTR: ['style'],
  });
  const doc = new DOMParser().parseFromString(`<div>${clean}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  const isRelative = (u: string) => !!u && !/^(?:[a-z]+:|\/\/|#|data:)/i.test(u);
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? '';
    if (isRelative(src)) img.setAttribute('src', `https://raw.githubusercontent.com/${fullName}/HEAD/${src.replace(/^\.?\//, '')}`);
    img.setAttribute('loading', 'lazy');
  }
  for (const a of root.querySelectorAll('a')) {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) continue;
    if (isRelative(href)) a.setAttribute('href', `https://github.com/${fullName}/blob/HEAD/${href.replace(/^\.?\//, '')}`);
    else if (href.startsWith('/')) a.setAttribute('href', `https://github.com${href}`);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  }
  const html = root.innerHTML;
  cache.set(fullName, html);
  return html;
}
