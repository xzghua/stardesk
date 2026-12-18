import { useState } from 'preact/hooks';
import { defineTheme } from '../types';
import {
  ActionButtons,
  ActiveFilters,
  AppearanceMenu,
  Brand,
  CardGrid,
  CompactTable,
  ConfigBanner,
  EmptyState,
  LoadMore,
  SearchBox,
  Sidebar,
  SortSelect,
  Stats,
  StatusSelect,
  StickyToggle,
  useDashboard,
} from '../_kit';
import './style.css';

/** 工作台：顶栏 + 左侧导航 + 卡片墙 / 表格（可切换） */
function Workbench() {
  const { total } = useDashboard();
  const [list, setList] = useState<'cards' | 'table'>(() => (localStorage.getItem('gsn-wb-list') as 'cards' | 'table') || 'cards');
  const choose = (v: 'cards' | 'table') => {
    setList(v);
    localStorage.setItem('gsn-wb-list', v);
  };
  return (
    <div class="app">
      <header class="topbar glass">
        <Brand />
        <Stats />
        <div class="right">
          <ActionButtons />
          <AppearanceMenu />
        </div>
      </header>
      <ConfigBanner />
      <div class="layout">
        <Sidebar />
        <main class="main">
          <div class="toolbar glass">
            <SearchBox />
            <SortSelect />
            <StatusSelect />
            <div class="seg-mini" title="卡片 / 表格">
              <button class={list === 'cards' ? 'on' : ''} onClick={() => choose('cards')}>
                卡片
              </button>
              <button class={list === 'table' ? 'on' : ''} onClick={() => choose('table')}>
                表格
              </button>
          </div>
          <StickyToggle />
          </div>
          <ActiveFilters />
          {total === 0 ? <EmptyState /> : list === 'cards' ? <CardGrid /> : <CompactTable />}
          <LoadMore />
        </main>
      </div>
    </div>
  );
}

export default defineTheme({
  meta: { id: 'workbench', name: '工作台', description: '顶栏 + 侧栏导航 + 卡片墙 / 表格，功能最全', icon: '🧰', order: 1 },
  Component: Workbench,
});
