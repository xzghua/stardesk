import { useState } from 'preact/hooks';
import { defineTheme } from '../types';
import {
  ActionButtons,
  ActiveFilters,
  AppearanceMenu,
  Brand,
  ConfigBanner,
  EmptyState,
  FilterBar,
  KanbanBoard,
  SearchBox,
  Stats,
  kanbanColumns,
  StickyToggle,
  useDashboard,
} from '../_kit';
import './style.css';

const LEVEL_KEY = 'gsn-board-level';

/** 看板：整页铺满分类列，一眼看清收藏结构；可以按一级或两级分类分列 */
function Board() {
  const { total } = useDashboard();
  const [level, setLevel] = useState(() => Number(localStorage.getItem(LEVEL_KEY)) || 1);
  const choose = (l: number) => {
    setLevel(l);
    localStorage.setItem(LEVEL_KEY, String(l));
  };
  return (
    <div class="bd-app">
      <header class="topbar glass">
        <Brand title="收藏看板" />
        <Stats />
        <div class="right">
          <ActionButtons labels={false} />
          <AppearanceMenu />
        </div>
      </header>
      <ConfigBanner />
      <div class="toolbar glass">
        <SearchBox />
        <FilterBar />
        <div class="seg-mini" title="分列方式">
          <button class={level === 1 ? 'on' : ''} onClick={() => choose(1)}>
            一级分类
          </button>
          <button class={level === 2 ? 'on' : ''} onClick={() => choose(2)}>
            两级分类
          </button>
          </div>
          <StickyToggle />
      </div>
      <ActiveFilters />
      {total === 0 ? <EmptyState /> : <KanbanBoard level={level} />}
    </div>
  );
}

export default defineTheme({
  meta: { id: 'board', name: '看板', description: '整页铺满分类列，支持一级 / 两级分类分列', icon: '🗂', order: 4 },
  Component: Board,
  arrange: (rows) => {
    const level = Number(localStorage.getItem(LEVEL_KEY)) || 1;
    return kanbanColumns(rows, level).flatMap(([, list]) => list);
  },
  paginate: false,
});
