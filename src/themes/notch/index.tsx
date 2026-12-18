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
  StickyToggle,
  Tags,
  Version,
  fmtStars,
  scrollIfSelected,
  starDate,
  useDashboard,
} from '../_kit';
import { avatarUrl } from '@/ui/lang-colors';
import './style.css';
import { rowId, splitName } from '@/core/model';

/**
 * 凹角：卡片的左上角（或右上角）向内凹进一个圆弧，项目头像做成圆形，正好嵌在凹槽里。
 * 凹槽用 CSS mask 挖出，描边和阴影用 drop-shadow 跟随挖空后的形状。
 */
function Notch() {
  const { rows, total, selected, open, prefs, setPrefs } = useDashboard();
  const side = prefs.notchSide;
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
            <div class="seg-mini" title="头像位置">
              <button class={side === 'left' ? 'on' : ''} onClick={() => setPrefs({ notchSide: 'left' })}>
                ◜ 左上
              </button>
              <button class={side === 'right' ? 'on' : ''} onClick={() => setPrefs({ notchSide: 'right' })}>
                右上 ◝
              </button>
            </div>
            <StickyToggle />
          </div>
          <ActiveFilters />
          {total === 0 ? (
            <EmptyState />
          ) : (
            <div class={`nt-grid side-${side}`}>
              {rows.map((row) => {
                const { rec } = row;
                const [owner, name] = splitName(rec.fullName);
                const sel = rowId(rec) === selected;
                return (
                  <article
                    key={rowId(rec)}
                    class={`nt-wrap${sel ? ' sel' : ''}${rec.status === 'unstarred' ? ' dim' : ''}`}
                    ref={scrollIfSelected(sel)}
                    onClick={() => open(rowId(rec))}
                  >
                    <div class="nt-card">
                      <header class="nt-head">
                        <div class="nt-title">
                          <div class="nt-owner">{owner}</div>
                          <div class="nt-name">{name}</div>
                        </div>
                        {row.stars > 0 && <span class="nt-stars">★ {fmtStars(row.stars)}</span>}
                      </header>
                      {rec.note ? <div class="nt-note">{rec.note}</div> : <div class="nt-note empty">✎ 还没写笔记，点开补一句</div>}
                      <div class="nt-desc">{rec.snapshot?.description ?? row.live?.description}</div>
                      <div class="nt-tags">
                        {rec.category && <span class="chip static on">{rec.category.replace(/\//g, ' / ')}</span>}
                        <Tags tags={rec.tags} />
                        <Badges row={row} />
                      </div>
                      <footer class="nt-foot">
                        <Lang language={row.language} />
                        <span>⭐ {starDate(row)}</span>
                        <Version row={row} />
                      </footer>
                    </div>
                    <img class="nt-avatar" src={avatarUrl(rec.fullName, 160, rec.platform)} alt="" loading="lazy" />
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
  meta: { id: 'notch', name: '凹角', description: '卡片一角向内凹陷，圆形项目头像正好嵌在凹槽里（左上 / 右上可选）', icon: '🔘', order: 3 },
  Component: Notch,
});
