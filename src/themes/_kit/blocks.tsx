/**
 * 列表积木：卡片墙、紧凑表格、分类看板、时间线。
 * 默认使用当前页面的 rows / selected / open，也可以传入 rows 覆盖（例如只显示某一组）。
 */
import type { Row } from '@/core/filters';
import {
  Avatar,
  Badges,
  CategoryChip,
  Lang,
  Note,
  RepoName,
  Tags,
  Version,
  fmtStars,
  scrollIfSelected,
  starDate,
} from '../shared';
import { useDashboard } from './context';
import './blocks.css';
import { rowId } from '@/core/model';

interface BlockProps {
  rows?: Row[];
}

function useBlock(rows?: Row[]) {
  const ctx = useDashboard();
  return { rows: rows ?? ctx.rows, selected: ctx.selected, open: ctx.open };
}

const dim = (row: Row) => (row.rec.status === 'unstarred' ? ' dim' : '');

// ───────────────────────── 卡片墙 ─────────────────────────

export function CardGrid(props: BlockProps) {
  const { rows, selected, open } = useBlock(props.rows);
  return (
    <div class="theme-cards">
      {rows.map((row) => {
        const { rec } = row;
        const desc = rec.snapshot?.description ?? row.live?.description;
        const sel = rowId(rec) === selected;
        return (
          <article key={rowId(rec)} class={`tc-card${sel ? ' sel' : ''}${dim(row)}`} ref={scrollIfSelected(sel)} onClick={() => open(rowId(rec))}>
            <header class="tc-top">
              <Avatar fullName={rec.fullName} platform={rec.platform} />
              <RepoName fullName={rec.fullName} platform={rec.platform} />
              {row.stars > 0 && <span class="tc-stars">★ {fmtStars(row.stars)}</span>}
            </header>
            <Note row={row} lines={3} />
            {desc && <div class="tc-desc">{desc}</div>}
            <div class="tc-tags">
              <CategoryChip category={rec.category} />
              <Tags tags={rec.tags} />
              <Badges row={row} />
            </div>
            <footer class="tc-foot">
              <Lang language={row.language} />
              <span>⭐ {starDate(row)}</span>
              <Version row={row} />
            </footer>
          </article>
        );
      })}
    </div>
  );
}

// ───────────────────────── 紧凑表格 ─────────────────────────

export function CompactTable(props: BlockProps & { columns?: 'full' | 'narrow' }) {
  const { rows, selected, open } = useBlock(props.rows);
  const narrow = props.columns === 'narrow';
  return (
    <div class={`theme-compact${narrow ? ' narrow' : ''}`}>
      <div class="tcp-row tcp-head">
        <span>仓库</span>
        <span>我的笔记</span>
        <span>分类 · 标签</span>
        <span>语言</span>
        <span class="r">Star 数</span>
        <span>Star 时间</span>
        <span>版本</span>
      </div>
      {rows.map((row) => {
        const { rec } = row;
        const sel = rowId(rec) === selected;
        return (
          <div key={rowId(rec)} class={`tcp-row${sel ? ' sel' : ''}${dim(row)}`} ref={scrollIfSelected(sel)} onClick={() => open(rowId(rec))}>
            <span class="tcp-repo">
              <Avatar fullName={rec.fullName} platform={rec.platform} size={18} />
              <RepoName fullName={rec.fullName} platform={rec.platform} />
            </span>
            <span class={`tcp-note${rec.note ? '' : ' empty'}`} title={rec.note || (rec.snapshot?.description ?? '')}>
              {rec.note || `✎ ${rec.snapshot?.description ?? row.live?.description ?? '待补充'}`}
            </span>
            <span class="tcp-tags">
              <CategoryChip category={rec.category} />
              <Tags tags={rec.tags} />
              <Badges row={row} />
            </span>
            <span>
              <Lang language={row.language} />
            </span>
            <span class="r muted">{row.stars ? fmtStars(row.stars) : ''}</span>
            <span class="muted">{starDate(row)}</span>
            <span class="muted">
              <Version row={row} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ───────────────────────── 分类看板 ─────────────────────────

const NONE = '未分类';

/** 按分类分列：level=1 只按一级分类，level=2 按前两级；数量多的列在前，未分类最后 */
export function kanbanColumns(rows: Row[], level = 1): [string, Row[]][] {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = r.rec.category ? r.rec.category.split('/').slice(0, level).join(' / ') : NONE;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return [...m.entries()].sort((a, b) => (a[0] === NONE ? 1 : b[0] === NONE ? -1 : b[1].length - a[1].length));
}

export function KanbanBoard(props: BlockProps & { level?: number }) {
  const { rows, selected, open } = useBlock(props.rows);
  const level = props.level ?? 1;
  return (
    <div class="theme-kanban">
      {kanbanColumns(rows, level).map(([name, list]) => (
        <section class="tk-col" key={name}>
          <header class="tk-col-head">
            <span class="tk-col-name">{name}</span>
            <span class="tk-count">{list.length}</span>
          </header>
          <div class="tk-list">
            {list.map((row) => {
              const { rec } = row;
              const sub = rec.category.split('/').slice(level).join(' / ');
              const sel = rowId(rec) === selected;
              return (
                <article key={rowId(rec)} class={`tk-card${sel ? ' sel' : ''}${dim(row)}`} ref={scrollIfSelected(sel)} onClick={() => open(rowId(rec))}>
                  <div class="tk-top">
                    <Avatar fullName={rec.fullName} platform={rec.platform} size={16} />
                    <RepoName fullName={rec.fullName} platform={rec.platform} />
                  </div>
                  <Note row={row} lines={2} />
                  <div class="tk-tags">
                    {sub && <span class="chip static on">{sub}</span>}
                    <Tags tags={rec.tags} />
                    <Badges row={row} />
                  </div>
                  <div class="tk-foot">
                    <Lang language={row.language} />
                    <Version row={row} />
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

// ───────────────────────── 时间线 ─────────────────────────

/** 按 Star 月份分组（新的在前） */
export function monthGroups(rows: Row[]): [string, Row[]][] {
  const sorted = [...rows].sort((a, b) => b.starredAt.localeCompare(a.starredAt));
  const m = new Map<string, Row[]>();
  for (const r of sorted) {
    const k = r.starredAt.slice(0, 7);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return [...m.entries()];
}

export function TimelineList(props: BlockProps) {
  const { rows, selected, open } = useBlock(props.rows);
  return (
    <div class="theme-timeline">
      {monthGroups(rows).map(([month, list]) => {
        const [y, mo] = month.split('-');
        return (
          <section class="tt-month" key={month} id={`m-${month}`}>
            <div class="tt-label">
              <div class="tt-m">{Number(mo)} 月</div>
              <div class="tt-y">{y}</div>
              <div class="tt-n">{list.length} 个</div>
            </div>
            <div class="tt-items">
              {list.map((row) => {
                const { rec } = row;
                const sel = rowId(rec) === selected;
                return (
                  <article key={rowId(rec)} class={`tt-item${sel ? ' sel' : ''}${dim(row)}`} ref={scrollIfSelected(sel)} onClick={() => open(rowId(rec))}>
                    <span class="tt-dot" />
                    <div class="tt-day">{row.starredAt.slice(8, 10)} 日</div>
                    <div class="tt-body">
                      <div class="tt-top">
                        <Avatar fullName={rec.fullName} platform={rec.platform} size={18} />
                        <RepoName fullName={rec.fullName} platform={rec.platform} />
                        <span class="tt-meta">
                          <Lang language={row.language} />
                          <Version row={row} />
                        </span>
                      </div>
                      <Note row={row} lines={2} />
                      <div class="tt-tags">
                        <CategoryChip category={rec.category} />
                        <Tags tags={rec.tags} />
                        <Badges row={row} />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
