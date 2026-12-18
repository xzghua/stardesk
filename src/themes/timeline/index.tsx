import { defineTheme } from '../types';
import {
  ActionButtons,
  ActiveFilters,
  AppearanceMenu,
  Brand,
  ConfigBanner,
  EmptyState,
  FilterBar,
  LoadMore,
  SearchBox,
  Stats,
  TimelineList,
  monthGroups,
  StickyToggle,
  useDashboard,
} from '../_kit';
import './style.css';

/** 时光轴：左侧年 / 月索引可快速跳转，右侧按月份展开 */
function Timeline() {
  const { rows, total } = useDashboard();
  const groups = monthGroups(rows);
  const years = new Map<string, [string, number][]>();
  for (const [m, list] of groups) {
    const y = m.slice(0, 4);
    if (!years.has(y)) years.set(y, []);
    years.get(y)!.push([m, list.length]);
  }
  return (
    <div class="tl-app">
      <header class="topbar glass">
        <Brand title="时光轴" />
        <Stats />
        <div class="right">
          <ActionButtons labels={false} />
          <AppearanceMenu />
        </div>
      </header>
      <ConfigBanner />
      <div class="tl-layout">
        <nav class="tl-index glass">
          {[...years.entries()].map(([y, months]) => (
            <div key={y} class="tl-year">
              <div class="tl-y">{y}</div>
              {months.map(([m, n]) => (
                <a key={m} class="tl-m" href={`#m-${m}`} onClick={(e) => (e.preventDefault(), document.getElementById(`m-${m}`)?.scrollIntoView({ behavior: 'smooth' }))}>
                  {Number(m.slice(5))} 月<span>{n}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <main class="main">
          <div class="toolbar glass">
            <SearchBox />
            <FilterBar show={['view', 'category', 'tag', 'language', 'platform', 'status']} />
            <StickyToggle />
          </div>
          <ActiveFilters />
          {total === 0 ? <EmptyState /> : <TimelineList />}
          <LoadMore />
        </main>
      </div>
    </div>
  );
}

export default defineTheme({
  meta: { id: 'timeline', name: '时光轴', description: '按 Star 的月份回顾，左侧年月索引快速跳转', icon: '🕰', order: 5 },
  Component: Timeline,
  arrange: (rows) => monthGroups(rows).flatMap(([, list]) => list),
});
