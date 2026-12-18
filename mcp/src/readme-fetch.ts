/**
 * 不带令牌读取公开仓库的 README：直接请求 raw.githubusercontent.com（不占 API 限流）。
 * 按常见文件名依次尝试，全部 404 视为没有 README。
 */

export const README_CANDIDATES = ['README.md', 'readme.md', 'README.MD', 'README', 'README.rst', 'README.zh-CN.md'];

export class ReadmeFetchError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ReadmeFetchError';
  }
}

export async function fetchPublicReadme(fullName: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const [owner, repo] = fullName.split('/');
  if (!owner || !repo) return null;
  const base = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/HEAD/`;
  const get = async (path: string): Promise<string | null> => {
    const res = await fetchImpl(base + path.split('/').map(encodeURIComponent).join('/'), { redirect: 'follow' });
    if (res.ok) return res.text();
    if (res.status === 404) return null;
    throw new ReadmeFetchError(res.status, `读取 ${fullName} 的 README 失败：HTTP ${res.status}`);
  };
  for (const name of README_CANDIDATES) {
    const text = await get(name);
    if (text === null) continue;
    // README 是符号链接时，raw 返回的是链接目标路径（如 vercel/next.js 的 "packages/next/README.md"），跟随一次
    const target = symlinkTarget(text);
    if (target) return (await get(target)) ?? text;
    return text;
  }
  return null;
}

/** 内容看起来像符号链接目标（单行、无空白、仓库内相对路径）时返回该路径 */
function symlinkTarget(text: string): string | null {
  const t = text.trim();
  if (!t || t.length > 300 || /\s/.test(t) || t.startsWith('/') || !/readme/i.test(t)) return null;
  const parts: string[] = [];
  for (const seg of t.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') return null; // 指向仓库外或需要解析上级目录：不跟随
    parts.push(seg);
  }
  return parts.length ? parts.join('/') : null;
}
