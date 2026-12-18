import { useEffect } from 'preact/hooks';
import { defineTheme } from '../types';
import {
  ActionButtons,
  AppearanceMenu,
  Avatar,
  Badges,
  Brand,
  CategoryTree,
  DetailPanel,
  FilterBar,
  LanguageList,
  LoadMore,
  RepoName,
  SearchBox,
  ViewNav,
  SavedViews,
  TagCloud,
  scrollIfSelected,
  starDate,
  useDashboard,
} from '../_kit';
import './style.css';
import { rowId } from '@/core/model';

/** 收件箱：左侧导航 / 中间列表 / 右侧常驻详情，像邮件客户端一样逐个整理 */
function Inbox() {
  const { rows, total, selected, open, detail, allRows } = useDashboard();
  // 没有打开的详情时，默认打开第一个
  useEffect(() => {
    if (!detail && rows[0]) open(rowId(rows[0].rec));
  }, [rows.length > 0 && rows[0]?.rec.fullName, !!detail]);

  return (
    <div class="ib-app">
      <header class="ib-top">
        <Brand title="收件箱" />
        <SearchBox />
        <FilterBar show={['platform', 'sort', 'status']} />
        <div class="ib-actions">
          <ActionButtons labels={false} />
          <AppearanceMenu />
        </div>
      </header>
      <div class="ib-body">
        <nav class="ib-nav">
          <h4>视图</h4>
          <ViewNav />
          <SavedViews />
          <h4>分类</h4>
          <CategoryTree />
          <h4>标签</h4>
          <TagCloud max={20} />
          <h4>语言</h4>
          <LanguageList />
        </nav>
        <section class="ib-list">
          <div class="ib-list-head">
            {total} 个 <span class="muted">· 共 {allRows.length}</span>
          </div>
          {rows.map((row) => {
            const { rec } = row;
            const sel = rowId(rec) === (detail ? rowId(detail.row.rec) : selected);
            return (
              <div key={rowId(rec)} class={`ib-item${sel ? ' sel' : ''}${rec.note ? '' : ' unread'}`} ref={scrollIfSelected(sel)} onClick={() => open(rowId(rec))}>
                <div class="ib-item-top">
                  <Avatar fullName={rec.fullName} platform={rec.platform} size={18} />
                  <RepoName fullName={rec.fullName} platform={rec.platform} />
                  <span class="ib-date">{starDate(row).slice(5)}</span>
                </div>
                <div class="ib-snippet">{rec.note || rec.snapshot?.description || row.live?.description || '（还没写笔记）'}</div>
                <div class="ib-meta">
                  {rec.category && <span class="ib-cat">{rec.category.replace(/\//g, ' / ')}</span>}
                  <Badges row={row} />
                </div>
              </div>
            );
          })}
          <LoadMore />
        </section>
        <section class="ib-detail">{detail ? <DetailPanel row={detail.row} closable={false} /> : <div class="empty-state">选择左侧的项目</div>}</section>
      </div>
    </div>
  );
}

export default defineTheme({
  meta: { id: 'inbox', name: '收件箱', description: '三栏：导航 / 列表 / 详情常驻，适合逐个整理补写笔记', icon: '📥', order: 2 },
  Component: Inbox,
  detail: 'inline',
});
