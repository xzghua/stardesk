/**
 * 自动发现 themes/<id>/index.tsx。以下划线开头的文件夹（如 _template）不会被加载。
 */
import type { Theme } from './types';

const modules = import.meta.glob<{ default: Theme }>(['./*/index.tsx', '!./_*/index.tsx'], { eager: true });

export const THEMES: Theme[] = Object.entries(modules)
  .filter(([path]) => !path.startsWith('./_'))
  .map(([, m]) => m.default)
  .sort((a, b) => (a.meta.order ?? 99) - (b.meta.order ?? 99) || a.meta.name.localeCompare(b.meta.name));

export const DEFAULT_THEME = 'workbench';

/** 旧版本保存的排版 id */
const LEGACY: Record<string, string> = { cards: 'workbench', compact: 'workbench', kanban: 'board' };

export function findTheme(id: string | null): Theme {
  if (id && LEGACY[id]) id = LEGACY[id]!;
  return THEMES.find((t) => t.meta.id === id) ?? THEMES.find((t) => t.meta.id === DEFAULT_THEME) ?? THEMES[0]!;
}
