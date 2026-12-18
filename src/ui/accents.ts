/**
 * 配色方案（强调色）。每套都给出浅色、深色两组值，自动适配明暗模式。
 * 生成的 CSS 同时作用于扩展页面（:root）和注入 GitHub 页面的 Shadow DOM（:host），
 * 所以管理页、设置页、GitHub 上的弹窗和卡片配色一致。
 */
export interface Accent {
  id: string;
  name: string;
  /** [浅色主色, 浅色渐变第二色, 浅色文字色] */
  light: [string, string, string];
  /** [深色主色, 深色渐变第二色, 深色文字色] */
  dark: [string, string, string];
}

export const ACCENTS: Accent[] = [
  { id: 'violet', name: '星云紫', light: ['#7c3aed', '#2563eb', '#6d28d9'], dark: ['#a78bfa', '#60a5fa', '#c4b5fd'] },
  { id: 'ocean', name: '深海蓝', light: ['#0284c7', '#0891b2', '#0369a1'], dark: ['#38bdf8', '#22d3ee', '#7dd3fc'] },
  { id: 'forest', name: '森林绿', light: ['#059669', '#65a30d', '#047857'], dark: ['#34d399', '#a3e635', '#6ee7b7'] },
  { id: 'sunset', name: '日落橙', light: ['#ea580c', '#db2777', '#c2410c'], dark: ['#fb923c', '#f472b6', '#fdba74'] },
  { id: 'rose', name: '玫瑰红', light: ['#e11d48', '#9333ea', '#be123c'], dark: ['#fb7185', '#c084fc', '#fda4af'] },
  { id: 'github', name: 'GitHub 蓝', light: ['#0969da', '#0969da', '#0969da'], dark: ['#4493f8', '#4493f8', '#4493f8'] },
  { id: 'graphite', name: '石墨灰', light: ['#334155', '#64748b', '#1e293b'], dark: ['#cbd5e1', '#94a3b8', '#e2e8f0'] },
];

export const DEFAULT_ACCENT = 'violet';

const vars = ([a, b, fg]: [string, string, string], dark: boolean) => `
  --gsn-accent: ${a};
  --gsn-accent-2: ${b};
  --gsn-accent-fg: ${fg};
  --gsn-accent-soft: color-mix(in srgb, ${a} ${dark ? 18 : 12}%, transparent);
  --gsn-accent-border: color-mix(in srgb, ${a} ${dark ? 50 : 40}%, transparent);
  --gsn-grad: linear-gradient(135deg, ${a}, ${b});
  --gsn-glow-1: color-mix(in srgb, ${a} ${dark ? 22 : 14}%, transparent);
  --gsn-glow-2: color-mix(in srgb, ${b} ${dark ? 20 : 12}%, transparent);
  --gsn-on-accent: ${dark && a.startsWith('#c') ? '#0d1117' : '#ffffff'};`;

/** 生成所有配色的 CSS。页面根元素 / Shadow 宿主上设置 data-accent 与明暗属性即可切换 */
export function accentCss(): string {
  return ACCENTS.map((ac) => {
    const sel = ac.id === DEFAULT_ACCENT ? `:root, :host, :root[data-accent='${ac.id}'], :host([data-accent='${ac.id}'])` : `:root[data-accent='${ac.id}'], :host([data-accent='${ac.id}'])`;
    const darkSel = `:root[data-accent='${ac.id}'][data-mode='dark'], :host([data-accent='${ac.id}'][data-theme='dark'])${
      ac.id === DEFAULT_ACCENT ? `, :root:not([data-accent])[data-mode='dark'], :host(:not([data-accent])[data-theme='dark'])` : ''
    }`;
    return `${sel} {${vars(ac.light, false)}\n}\n${darkSel} {${vars(ac.dark, true)}\n}`;
  }).join('\n');
}
