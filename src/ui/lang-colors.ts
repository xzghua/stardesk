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

export const avatarUrl = (fullName: string, size = 40) =>
  `https://github.com/${fullName.split('/')[0]}.png?size=${size}`;
