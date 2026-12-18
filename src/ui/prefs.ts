/**
 * 界面偏好（在设置页修改，管理页实时生效）。存在 localStorage，扩展页面之间共享。
 */
import { useEffect, useState } from 'preact/hooks';

export interface Prefs {
  /** 搜索与筛选栏滚动时吸顶 */
  stickyToolbar: boolean;
  /** 侧栏跟随滚动 */
  stickySidebar: boolean;
  /** 顶栏显示统计（待补充、新版本……） */
  showStats: boolean;
  /** 卡片上显示仓库简介（自己的笔记之外） */
  showDescription: boolean;
  /** 凹角主题：头像在左上角还是右上角 */
  notchSide: 'left' | 'right';
}

export const DEFAULT_PREFS: Prefs = {
  stickyToolbar: true,
  stickySidebar: true,
  showStats: true,
  showDescription: true,
  notchSide: 'left',
};

const KEY = 'gsn-prefs';

export function getPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function usePrefs(): [Prefs, (patch: Partial<Prefs>) => void] {
  const [prefs, setState] = useState(getPrefs);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key === KEY) setState(getPrefs());
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  const set = (patch: Partial<Prefs>) => {
    const next = { ...getPrefs(), ...patch };
    localStorage.setItem(KEY, JSON.stringify(next));
    setState(next);
  };
  return [prefs, set];
}
