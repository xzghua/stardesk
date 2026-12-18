import { defineTheme } from '../types';
import {
  ActionButtons,
  ActiveFilters,
  AppearanceMenu,
  Avatar,
  Badges,
  CategoryChip,
  EmptyState,
  FilterBar,
  Lang,
  LoadMore,
  RepoName,
  SearchBox,
  Tags,
  KindSwitch,
  Version,
  scrollIfSelected,
  starDate,
  useDashboard,
} from '../_kit';
import { repoUrl, rowId, UNCATEGORIZED } from '@/core/model';
import './style.css';

/** 聚光灯：像搜索引擎一样，以一个大搜索框为中心，结果是宽松的单列 */
function Spotlight() {
  const { rows, total, facets, filter, setFilter, selected, open, allRows, kind, viewMeta } = useDashboard();
  const topCats = facets.categories.filter((c) => c.depth === 0 && c.path !== UNCATEGORIZED).sort((a, b) => b.count - a.count).slice(0, 8);
  return (
    <div class="sp-app">
      <div class="sp-corner">
        <ActionButtons labels={false} />
        <AppearanceMenu />
      </div>
      <section class="sp-hero">
        <div class="sp-logo">{kind === 'forks' ? '⑂' : '★'}</div>
        <KindSwitch />
        {kind === 'forks' ? (
          <>
            <h1>
              你有 <span class="sp-num">{allRows.length}</span> 个 Fork
            </h1>
            <p class="muted">
              {facets.views.changed} 个有自己的改动 · {facets.views.behind} 个落后上游 · {facets.views.untouched} 个从未修改
            </p>
          </>
        ) : (
          <>
            <h1>
              你收藏了 <span class="sp-num">{allRows.length}</span> 个项目
            </h1>
            <p class="muted">
              {facets.views.needs_note} 个还没写笔记 · {facets.views.updates} 个有新版本 · {facets.categories.filter((c) => c.depth === 0).length} 个分类
            </p>
          </>
        )}
        <SearchBox size="large" placeholder="想找什么？试试「go 限流」「#在用」「数据库」" />
        <div class="sp-quick">
          {viewMeta.filter(([v]) => v !== 'all' && facets.views[v] > 0).map(([v, icon, label]) => (
            <button key={v} class={`chip${filter.view === v ? ' on' : ''}`} onClick={() => setFilter({ view: filter.view === v ? 'all' : v })}>
              {icon} {label} {facets.views[v]}
            </button>
          ))}
          {topCats.map((c) => (
            <button key={c.path} class={`chip${filter.category === c.path ? ' on' : ''}`} onClick={() => setFilter({ category: filter.category === c.path ? '' : c.path })}>
              📂 {c.path} {c.count}
            </button>
          ))}
          {facets.tags.slice(0, 6).map(([t, n]) => (
            <button key={t} class={`chip${filter.tag === t ? ' on' : ''}`} onClick={() => setFilter({ tag: filter.tag === t ? '' : t })}>
              #{t} {n}
            </button>
          ))}
        </div>
      </section>

      <section class="sp-results">
        <div class="sp-filters">
          <FilterBar />
        </div>
        <ActiveFilters />
        {total === 0 ? (
          <EmptyState />
        ) : (
          rows.map((row) => {
            const { rec } = row;
            const sel = rowId(rec) === selected;
            const desc = rec.snapshot?.description ?? row.live?.description;
            return (
              <article key={rowId(rec)} class={`sp-item${sel ? ' sel' : ''}`} ref={scrollIfSelected(sel)} onClick={() => open(rowId(rec))}>
                <Avatar fullName={rec.fullName} platform={rec.platform} size={40} />
                <div class="sp-body">
                  <div class="sp-url">{repoUrl(rec).replace(/^https?:\/\//, '')}</div>
                  <div class="sp-title">
                    <RepoName fullName={rec.fullName} platform={rec.platform} />
                  </div>
                  <div class={`sp-note${rec.note ? '' : ' empty'}`}>{rec.note || `✎ 还没写笔记 —— ${desc ?? ''}`}</div>
                  {rec.note && desc && <div class="sp-desc">{desc}</div>}
                  <div class="sp-meta">
                    <CategoryChip category={rec.category} />
                    <Tags tags={rec.tags} />
                    <Badges row={row} />
                    <span class="sp-facts">
                      <Lang language={row.language} />
                      <span>⭐ {starDate(row)}</span>
                      <Version row={row} />
                    </span>
                  </div>
                </div>
              </article>
            );
          })
        )}
        <LoadMore />
      </section>
    </div>
  );
}

export default defineTheme({
  meta: { id: 'spotlight', name: '聚光灯', description: '搜索为中心的极简页面，像搜索引擎一样找东西', icon: '🔦', order: 3 },
  Component: Spotlight,
});
