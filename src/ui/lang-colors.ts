/** 常见语言在 GitHub 上的颜色（linguist），其余按名字哈希生成 */
const COLORS: Record<string, string> = {
  TypeScript: '#3178c6', JavaScript: '#f1e05a', Python: '#3572A5', Go: '#00ADD8', Rust: '#dea584',
  Java: '#b07219', Kotlin: '#A97BFF', Swift: '#F05138', 'C++': '#f34b7d', C: '#555555', 'C#': '#178600',
  Ruby: '#701516', PHP: '#4F5D95', Shell: '#89e051', Vue: '#41b883', Svelte: '#ff3e00', HTML: '#e34c26',
  CSS: '#663399', SCSS: '#c6538c', Dart: '#00B4AB', Lua: '#000080', Zig: '#ec915c', Elixir: '#6e4a7e',
  Haskell: '#5e5086', Scala: '#c22d40', 'Jupyter Notebook': '#DA5B0B', Dockerfile: '#384d54', Nix: '#7e7eff',
  MDX: '#fcb32c', Markdown: '#083fa1', 'Objective-C': '#438eff', R: '#198CE7', Julia: '#a270ba', OCaml: '#ef7a08',
};

export function langColor(lang: string | null | undefined): string {
  if (!lang) return 'transparent';
  const c = COLORS[lang];
  if (c) return c;
  let h = 0;
  for (const ch of lang) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 55%)`;
}

/**
 * 仓库 owner 的头像。GitHub 用 github.com/<owner>.png；
 * 其他平台没有统一的头像地址，用首字母生成一个 SVG。
 */
export function avatarUrl(fullName: string, size = 40, platform = 'github'): string {
  const owner = fullName.split('/')[0] ?? '';
  if (platform === 'github') return `https://github.com/${owner}.png?size=${size}`;
  // 颜色按 owner 名字散列（平台由旁边的平台小方块表示，这里不重复）
  let h = 0;
  for (const ch of owner) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const color = `hsl(${h} 35% 45%)`;
  const letter = (owner[0] ?? '?').toUpperCase().replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${color}"/><text x="20" y="27" font-family="system-ui,sans-serif" font-size="20" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
