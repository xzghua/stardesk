import { defineTheme } from '../types';
import {
  ActionButtons,
  ActiveFilters,
  AppearanceMenu,
  Badges,
  Brand,
  ConfigBanner,
  EmptyState,
  Lang,
  LoadMore,
  SearchBox,
  Sidebar,
  SortSelect,
  Stats,
  StatusSelect,
  Tags,
  Version,
  fmtStars,
  scrollIfSelected,
  starDate,
  StickyToggle,
  useDashboard,
} from '../_kit';
import { avatarUrl } from '@/ui/lang-colors';
import './style.css';
import { rowId, splitName } from '@/core/model';

/** 磁贴：项目头像嵌在卡片左上角，和卡片融为一体；头像的模糊色晕铺在卡片顶部 */
function Tiles() {
  const { rows, total, selected, open } = useDashboard();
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
            <StickyToggle />
          </div>
          <ActiveFilters />
          {total === 0 ? (
            <EmptyState />
          ) : (
            <div class="ti-grid">
              {rows.map((row) => {
                const { rec } = row;
                const [owner, name] = splitName(rec.fullName);
                const sel = rowId(rec) === selected;
                const avatar = avatarUrl(rec.fullName, 160, rec.platform);
                return (
                  <article
                    key={rowId(rec)}
                    class={`ti-card${sel ? ' sel' : ''}${rec.status === 'unstarred' ? ' dim' : ''}`}
                    ref={scrollIfSelected(sel)}
                    onClick={() => open(rowId(rec))}
                  >
                    <div class="ti-glow" style={{ backgroundImage: `url("${avatar}")` }} />
                    <header class="ti-head">
                      <img class="ti-avatar" src={avatar} alt="" loading="lazy" />
                      <div class="ti-title">
                        <div class="ti-owner">{owner}</div>
                        <div class="ti-name">{name}</div>
                      </div>
                      {row.stars > 0 && <span class="ti-stars">★ {fmtStars(row.stars)}</span>}
                    </header>
                    <div class="ti-body">
                      {rec.note ? <div class="ti-note">{rec.note}</div> : <div class="ti-note empty">✎ 还没写笔记，点开补一句</div>}
                      <div class="ti-desc">{rec.snapshot?.description ?? row.live?.description}</div>
                      <div class="ti-tags">
                        {rec.category && <span class="chip static on">{rec.category.replace(/\//g, ' / ')}</span>}
                        <Tags tags={rec.tags} />
                        <Badges row={row} />
                      </div>
                    </div>
                    <footer class="ti-foot">
                      <Lang language={row.language} />
                      <span>⭐ {starDate(row)}</span>
                      <Version row={row} />
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
          <LoadMore />
        </main>
      </div>
    </div>
  );
}

export default defineTheme({
  meta: { id: 'tiles', name: '磁贴', description: '项目头像嵌在卡片左上角、与卡片融为一体，辨识度最高', icon: '🧩', order: 2 },
  Component: Tiles,
});
