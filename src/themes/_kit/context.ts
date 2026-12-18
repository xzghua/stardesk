import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Facets, Filter, Row, View } from '@/core/filters';
import type { Taxonomy } from '@/core/messages';
import type { ExtUpdate } from '@/core/project';
import type { Mode } from '@/ui/appearance';
import type { Prefs } from '@/ui/prefs';
import type { ThemeMeta } from '../types';

export type DetailTab = 'readme' | 'note';

export interface SavedView {
  id: string;
  name: string;
  filter: Filter;
}

/** 视图：id、图标、名称（Star 模式和 Fork 模式各一套） */
export type ViewMeta = [View, string, string];

/** 主题能拿到的全部状态与动作 */
export interface DashboardCtx {
  /** 当前看的是 Star 收藏还是我的 Fork（同一套主题、配色） */
  kind: 'stars' | 'forks';
  setKind: (k: 'stars' | 'forks') => void;
  /** 当前模式下的视图列表（侧栏「视图」、筛选栏、快捷筛选都用它） */
  viewMeta: ViewMeta[];
  /** Fork 模式的状态 */
  forks: {
    configured: boolean;
    /** public：只有公开 Fork（主令牌）；all：含私有（Fork 令牌） */
    scope: 'public' | 'all';
    /** Fork 令牌有写权限：可以一键同步上游 */
    canWrite: boolean;
    token: string;
    scannedAt: string | null;
    progress: { done: number; total: number } | null;
    error: string;
    rescan: () => void;
  };

  /** 当前要显示的条目（已筛选、排序、主题重排、分页） */
  rows: Row[];
  /** 筛选后的总数（不受分页影响） */
  total: number;
  hasMore: boolean;
  loadMore: () => void;
  /** 全部记录（未筛选） */
  allRows: Row[];
  facets: Facets;
  taxonomy: Taxonomy;

  filter: Filter;
  setFilter: (patch: Partial<Filter>) => void;
  clearFilter: () => void;

  /** 键盘选中的仓库 */
  selected: string | null;
  select: (fullName: string | null) => void;
  /** 打开详情（抽屉或主题的内嵌面板） */
  open: (fullName: string, tab?: DetailTab) => void;
  detail: { row: Row; tab: DetailTab; confirmUnstar: boolean } | null;
  setDetailTab: (t: DetailTab) => void;
  setConfirmUnstar: (v: boolean) => void;
  closeDetail: () => void;

  savedViews: SavedView[];
  saveView: () => void;
  removeView: (id: string) => void;

  sync: { text: string; error: boolean; configured: boolean; run: () => void };
  actions: { importStars: () => void; exportAs: (kind: 'md' | 'json') => void; showHelp: () => void };
  appearance: {
    mode: Mode;
    setMode: (m: Mode) => void;
    accent: string;
    setAccent: (id: string) => void;
    layout: string;
    setLayout: (id: string) => void;
    layouts: ThemeMeta[];
  };
  searchRef: { current: HTMLInputElement | null };
  /** 界面偏好（设置页里改） */
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
  /** 提醒：插件有新版本 / 改了代码但插件还没重新加载 */
  notice: { ext: ExtUpdate | null; stale: boolean; dismiss: (kind: 'ext' | 'stale') => void };
}

export const DashCtx = createContext<DashboardCtx | null>(null);

export function useDashboard(): DashboardCtx {
  const c = useContext(DashCtx);
  if (!c) throw new Error('useDashboard 只能在管理页主题里使用');
  return c;
}
