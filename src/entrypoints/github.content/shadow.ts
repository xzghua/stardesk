import { browser } from 'wxt/browser';
import { widgetCss as css } from '@/ui/widget-css';

/** 用户在管理页选的配色，注入的组件跟着用 */
let accent = '';
const hosts = new Set<HTMLElement>();
void browser.storage.local.get('accent').then((o) => setAccent((o.accent as string) ?? ''));
browser.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.accent) setAccent((changes.accent.newValue as string) ?? '');
});
function setAccent(id: string) {
  accent = id;
  for (const h of hosts) {
    if (!h.isConnected) hosts.delete(h);
    else if (id) h.setAttribute('data-accent', id);
  }
}

export interface ShadowMount {
  host: HTMLElement;
  root: HTMLElement;
}

/** GitHub 当前是否暗色：看页面实际背景色的亮度（兼容 auto / 自定义主题） */
export function isDarkPage(): boolean {
  const mode = document.documentElement.getAttribute('data-color-mode');
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  const m = getComputedStyle(document.body).backgroundColor.match(/\d+/g);
  if (!m || m.length < 3) return matchMedia('(prefers-color-scheme: dark)').matches;
  const [r, g, b] = m.map(Number) as [number, number, number];
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/**
 * 创建一个 Shadow DOM 容器：样式与 GitHub 互不影响。
 * 同时拦截键盘事件冒泡——否则在输入框里打字会触发 GitHub 的全局快捷键（s、t、g 等），
 * 因为事件跨出 Shadow DOM 后 target 会被重定向为宿主元素，GitHub 认不出是输入框。
 */
export function createShadowMount(marker: string): ShadowMount {
  const host = document.createElement('div');
  host.setAttribute(marker, '');
  host.setAttribute('data-theme', isDarkPage() ? 'dark' : 'light');
  if (accent) host.setAttribute('data-accent', accent);
  hosts.add(host);
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const root = document.createElement('div');
  shadow.append(style, root);
  for (const type of ['keydown', 'keyup', 'keypress'] as const) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }
  return { host, root };
}
