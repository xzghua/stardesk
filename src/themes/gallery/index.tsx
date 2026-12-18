import { defineTheme } from '../types';
import {
  ActionButtons,
  AppearanceMenu,
  Badges,
  Brand,
  EmptyState,
  FilterBar,
  LoadMore,
  SearchBox,
  Tags,
  Version,
  fmtStars,
  scrollIfSelected,
  useDashboard,
} from '../_kit';
import { rowId, UNCATEGORIZED, splitName } from '@/core/model';
import './style.css';
import { avatarUrl } from '@/ui/lang-colors';

/** 画廊：用 GitHub 的仓库预览图做封面，大卡片瀑布流，适合"逛"自己的收藏 */
function Gallery() {
  const { rows, total, facets, filter, setFilter, selected, open } = useDashboard();
  const tops = facets.categories.filter((c) => c.depth === 0).sort((a, b) => (a.path === UNCATEGORIZED ? 1 : b.path === UNCATEGORIZED ? -1 : b.count - a.count));
  return (
    <div class="gl-app">
      <header class="gl-head">
        <Brand title="收藏画廊" />
        <SearchBox placeholder="搜索…" />
        <div class="gl-actions">
          <ActionButtons labels={false} />
          <AppearanceMenu />
        </div>
      </header>
      <nav class="gl-tabs">
        <button class={!filter.category ? 'on' : ''} onClick={() => setFilter({ category: '' })}>
          全部 <span>{facets.total}</span>
        </button>
        {tops.map((c) => (
          <button key={c.path} class={filter.category === c.path ? 'on' : ''} onClick={() => setFilter({ category: c.path })}>
            {c.path === UNCATEGORIZED ? '未分类' : c.path} <span>{c.count}</span>
          </button>
        ))}
      </nav>
      <div class="gl-filters">
        <FilterBar show={['view', 'tag', 'language', 'platform', 'sort', 'status']} />
      </div>
      {total === 0 ? (
        <EmptyState />
      ) : (
        <div class="gl-grid">
          {rows.map((row) => {
            const { rec } = row;
            const sel = rowId(rec) === selected;
            const [owner, name] = splitName(rec.fullName);
            return (
              <article key={rowId(rec)} class={`gl-card${sel ? ' sel' : ''}`} ref={scrollIfSelected(sel)} onClick={() => open(rowId(rec))}>
                <div class="gl-cover">
                  <img
                    src={
                      (rec.platform ?? 'github') === 'github'
                        ? `https://opengraph.githubassets.com/1/${rec.fullName}`
                        : avatarUrl(rec.fullName, 200, rec.platform)
                    }
                    alt=""
                    loading="lazy"
                    onError={(e) => {
                      // 预览图加载失败：退回到 owner 头像
                      const img = e.currentTarget;
                      if (img.dataset.fallback) return;
                      img.dataset.fallback = '1';
                      img.classList.add('fallback');
                      img.src = avatarUrl(rec.fullName, 200, rec.platform);
                    }}
                  />
                  {row.update && <span class="gl-flag">🔔 {row.update.to}</span>}
                </div>
                <div class="gl-body">
                  <div class="gl-name">
                    <span class="muted">{owner} /</span> <b>{name}</b>
                    {row.stars > 0 && <span class="gl-stars">★ {fmtStars(row.stars)}</span>}
                  </div>
                  <div class={`gl-note${rec.note ? '' : ' empty'}`}>{rec.note || '✎ 还没写笔记'}</div>
                  <div class="gl-tags">
                    {rec.category && <span class="chip static on">{rec.category.split('/').pop()}</span>}
                    <Tags tags={rec.tags} />
                    <Badges row={row} />
                    <span class="gl-ver">
                      <Version row={row} />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <LoadMore />
    </div>
  );
}

export default defineTheme({
  meta: { id: 'gallery', name: '画廊', description: '仓库预览图做封面的大卡片瀑布流，适合闲逛', icon: '🖼', order: 6 },
  Component: Gallery,
});
