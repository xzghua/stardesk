/**
 * 插件自带页面（管理页、设置页）的明暗模式：跟随系统 / 浅色 / 深色。
 * 存在 localStorage（扩展页面同源共享），页面加载时同步读取，避免闪烁。
 * GitHub 页面上注入的组件不受此影响，始终跟随 GitHub 自身的主题。
 */
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { ACCENTS, DEFAULT_ACCENT } from './accents';

export type Mode = 'auto' | 'light' | 'dark';
const KEY = 'gsn-mode';
const media = matchMedia('(prefers-color-scheme: dark)');

export function getMode(): Mode {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'auto';
}

export function resolveMode(m: Mode): 'light' | 'dark' {
  return m === 'auto' ? (media.matches ? 'dark' : 'light') : m;
}

function apply(m: Mode) {
  document.documentElement.dataset.mode = resolveMode(m);
}

// ───── 配色方案 ─────
const ACCENT_KEY = 'gsn-accent';

export function getAccent(): string {
  const v = localStorage.getItem(ACCENT_KEY);
  return ACCENTS.some((a) => a.id === v) ? v! : DEFAULT_ACCENT;
}

function applyAccent(id: string) {
  document.documentElement.dataset.accent = id;
}

/** 当前配色；修改时同时写入扩展存储，让 GitHub 页面上的弹窗和卡片也跟着换色 */
export function useAccent(): [string, (id: string) => void] {
  const [accent, setAccentState] = useState(getAccent);
  useEffect(() => {
    const sync = () => {
      applyAccent(getAccent());
      setAccentState(getAccent());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const set = (id: string) => {
    localStorage.setItem(ACCENT_KEY, id);
    applyAccent(id);
    setAccentState(id);
    void browser.storage.local.set({ accent: id });
  };
  return [accent, set];
}

/** 页面入口最先调用 */
apply(getMode());
applyAccent(getAccent());

/** 当前生效的明暗（随设置和系统变化） */
export function useMode(): [Mode, 'light' | 'dark', (m: Mode) => void] {
  const [mode, setModeState] = useState(getMode);
  const [resolved, setResolved] = useState(() => resolveMode(getMode()));
  useEffect(() => {
    const sync = () => {
      const m = getMode();
      apply(m);
      setModeState(m);
      setResolved(resolveMode(m));
    };
    media.addEventListener('change', sync);
    // 另一个扩展页面里改了设置
    window.addEventListener('storage', sync);
    return () => {
      media.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const set = (m: Mode) => {
    localStorage.setItem(KEY, m);
    apply(m);
    setModeState(m);
    setResolved(resolveMode(m));
  };
  return [mode, resolved, set];
}
