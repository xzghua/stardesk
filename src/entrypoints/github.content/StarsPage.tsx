/**
 * github.com/{user}?tab=stars 页面增强：
 * - 列表上方：我的整个收藏的概况（统计、分类分布、常用标签、搜索笔记），可收起；
 *   以及"只看本页"筛选（待补充 / 有新版本 / 某分类）
 * - 每个仓库下方：我的分类 / 标签 / 描述 / 状态提示 / Star 时间，可以直接补写
 * 看别人的 stars 页时，统计仍是我自己的收藏，只标注我记过的仓库。
 */
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { fmtDate, fmtVersion } from '@/core/format';
import { HEALTH_LABEL } from '@/core/insights';
import { send, type Taxonomy } from '@/core/messages';
import type { RepoRecord } from '@/core/model';
import { parseRepoPath } from '@/core/paths';
import { needsReview } from '@/core/records';
import type { CategoryNode, StarRowData, StarsOverview } from '@/core/stars-overview';
import { NoteEditor, type NoteValue } from '@/ui/NoteEditor';
import { createShadowMount, type ShadowMount } from './shadow';

const FRAME = 'turbo-frame#user-starred-repos';
const ITEM = 'div.col-12.d-block.width-full.border-bottom';
const ROW_MARK = 'data-gsn-star-row';
const BAR_MARK = 'data-gsn-stars-overview';
const COLLAPSE_KEY = 'gsn-stars-overview-collapsed';
/** 整体统计的缓存时间 */
const OVERVIEW_TTL = 60_000;

export function isStarsPage(): boolean {
  return new URLSearchParams(location.search).get('tab') === 'stars' && !!document.querySelector(FRAME);
}

interface Item {
  el: HTMLElement;
  fullName: string;
}

function findItems(): Item[] {
  const out: Item[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(`${FRAME} ${ITEM}`)) {
    const href = el.querySelector('h3 a')?.getAttribute('href');
    const p = href ? parseRepoPath(href) : null;
    if (p) out.push({ el, fullName: p.fullName });
  }
  return out;
}

const same = (a: string, b: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const catLabel = (c: string) => c.replace(/\//g, ' / ');
const topOf = (c: string) => c.split('/')[0] ?? c;

/** 页面主人（/{user}?tab=stars）与当前登录用户 */
function pageOwner(): string {
  return location.pathname.split('/').filter(Boolean)[0] ?? '';
}
function viewer(): string {
  return document.querySelector('meta[name="user-login"]')?.getAttribute('content') ?? '';
}
const isOwnPage = () => same(viewer(), pageOwner());

// ───────────────────────── 状态 ─────────────────────────

type PageFilter = '' | 'needs_note' | 'updates' | 'review' | 'mine' | `cat:${string}`;

const rows = new Map<string, StarRowData | null>();
let overview: { data: StarsOverview | null; error: string; at: number } | null = null;
let overviewLoading = false;
let bar: ShadowMount | null = null;
let filter: PageFilter = '';
let pending = false;
let hooks: { taxonomy: () => Taxonomy; onSaved: () => void } = { taxonomy: () => ({ categories: [], tags: [] }), onSaved: () => {} };

const rowOf = (fullName: string) => rows.get(fullName.toLowerCase()) ?? null;

export async function enhanceStarsPage(taxonomy: () => Taxonomy, onSaved: () => void): Promise<void> {
  hooks = { taxonomy, onSaved };
  // 先把概况面板放上（加载中状态），避免数据回来后整个列表再往下跳一次
  renderBar();
  if (!overview || Date.now() - overview.at > OVERVIEW_TTL) void loadOverview();
  if (pending) return;

  const missing = findItems()
    .filter((i) => !rows.has(i.fullName.toLowerCase()))
    .map((i) => i.fullName);
  if (missing.length) {
    pending = true;
    try {
      const got = await send<Record<string, StarRowData | null>>({ type: 'GET_ROWS', fullNames: missing });
      for (const name of missing) rows.set(name.toLowerCase(), got[name] ?? null);
    } catch (e) {
      console.warn('[gsn] 读取记录失败', e);
      return;
    } finally {
      pending = false;
    }
  }

  // 等待期间 turbo-frame 可能已换页：重新取一次
  const items = findItems();
  for (const it of items) {
    if (!rows.has(it.fullName.toLowerCase())) continue;
    placeRow(it);
  }
  applyFilter(items);
  renderBar();
  if (items.some((i) => !rows.has(i.fullName.toLowerCase()))) setTimeout(() => void enhanceStarsPage(taxonomy, onSaved), 50);
}

async function loadOverview(force = false) {
  if (overviewLoading && !force) return;
  overviewLoading = true;
  try {
    const data = await send<StarsOverview>({ type: 'GET_STARS_OVERVIEW' });
    overview = { data, error: '', at: Date.now() };
  } catch (e) {
    overview = { data: overview?.data ?? null, error: e instanceof Error ? e.message : String(e), at: Date.now() };
  } finally {
    overviewLoading = false;
  }
  renderBar();
}

// ───────────────────────── 每个仓库 ─────────────────────────

function placeRow(it: Item) {
  const hosts = [...it.el.querySelectorAll<HTMLElement>(`[${ROW_MARK}]`)];
  let host = hosts.find((h) => h.getAttribute(ROW_MARK) === it.fullName && h.shadowRoot);
  for (const h of hosts) if (h !== host) h.remove();
  if (!host) {
    const mount = createShadowMount(ROW_MARK);
    host = mount.host;
    host.setAttribute(ROW_MARK, it.fullName);
    // 插在描述之后、语言/star 数那一行之前
    const meta = it.el.querySelector(':scope > .f6.color-fg-muted');
    if (meta) meta.before(host);
    else it.el.append(host);
  }
  const root = host.shadowRoot?.lastElementChild as HTMLElement | null;
  if (root) renderRow(root, it.fullName);
}

function renderRow(root: HTMLElement, fullName: string) {
  render(
    <StarRow fullName={fullName} data={rowOf(fullName)} own={isOwnPage()} taxonomy={hooks.taxonomy} onSave={(v) => saveRow(fullName, v)} />,
    root,
  );
}

async function saveRow(fullName: string, v: NoteValue) {
  const prev = rowOf(fullName);
  const rec = await send<RepoRecord>({ type: 'SAVE_NOTE', fullName: prev?.record.fullName ?? fullName, ...v });
  // 新版本 / 健康度不受笔记影响，沿用；没有记录时重新取一次
  if (prev) rows.set(fullName.toLowerCase(), { ...prev, record: rec });
  else {
    rows.delete(fullName.toLowerCase());
    const got = await send<Record<string, StarRowData | null>>({ type: 'GET_ROWS', fullNames: [fullName] }).catch(() => null);
    rows.set(fullName.toLowerCase(), got?.[fullName] ?? { record: rec, update: null, health: null, starredAt: rec.createdAt });
  }
  hooks.onSaved();
  const items = findItems();
  for (const it of items) if (same(it.fullName, fullName)) placeRow(it);
  applyFilter(items);
  void loadOverview(true);
}

function StarRow(props: { fullName: string; data: StarRowData | null; own: boolean; taxonomy: () => Taxonomy; onSave: (v: NoteValue) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const rec = props.data?.record ?? null;

  if (editing) {
    return (
      <div class="srow editing">
        <div class="srow-edit-head">
          ✎ 我的笔记 <span class="muted">· {props.fullName}</span>
        </div>
        <NoteEditor
          initial={{ note: rec?.note ?? '', category: rec?.category ?? '', tags: rec?.tags ?? [] }}
          suggestedNote={rec?.snapshot?.description}
          taxonomy={props.taxonomy()}
          autoFocus
          onSave={async (v) => {
            await props.onSave(v);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  // 别人的 stars 页：只标注我记过的仓库
  if (!props.data || !rec) {
    if (!props.own) return null;
    return (
      <div class="srow empty">
        <span class="srow-cta">✎ 还没记笔记</span>
        <span class="muted small">写一句它是做什么的，以后就不会忘</span>
        <button class="link srow-act" type="button" onClick={() => setEditing(true)}>
          补一句 →
        </button>
      </div>
    );
  }

  const { update, health, starredAt } = props.data;
  const ver = fmtVersion(rec);
  const review = needsReview(rec);
  const former = rec.formerNames[rec.formerNames.length - 1];

  return (
    <div class={`srow${rec.note ? '' : ' no-note'}`}>
      <div class="srow-head">
        <span class={`chip static srow-cat${rec.category ? ' on' : ''}`} title={rec.category || '未分类'}>
          {rec.category ? catLabel(rec.category) : '未分类'}
        </span>
        {rec.tags.map((t) => (
          <span class="tag" key={t}>
            {t}
          </span>
        ))}
        {review && <span class="badge ai">🤖 AI 待确认</span>}
        {update && (
          <span class="badge ok" title="Star 时的版本 → 最新 release">
            🔔 新版本 {update.from} → {update.to}
          </span>
        )}
        {health && <span class={`badge ${health === 'archived' ? 'muted' : 'warn'}`}>{HEALTH_LABEL[health]}</span>}
        {former && (
          <span class="badge muted" title={`曾用名：${rec.formerNames.join('、')}`}>
            已改名（原名 {former}）
          </span>
        )}
        {rec.status === 'unstarred' && <span class="badge muted">已取消 Star</span>}
        <span class="srow-meta">
          {starredAt && <span>⭐ 收藏于 {fmtDate(starredAt)}</span>}
          {ver && !update && (
            <span>
              · {rec.snapshot?.source === 'import' ? '导入时' : '当时'} {ver}
            </span>
          )}
          {review && (
            <button class="link srow-act" type="button" onClick={() => void props.onSave({ note: rec.note, category: rec.category, tags: rec.tags })}>
              ✓ 确认
            </button>
          )}
          <button class="link srow-act" type="button" onClick={() => setEditing(true)}>
            编辑
          </button>
        </span>
      </div>
      {rec.note ? (
        <div class="srow-note">{rec.note}</div>
      ) : (
        <div class="srow-note empty">
          ✎ 还没写描述 ·{' '}
          <button class="link" type="button" onClick={() => setEditing(true)}>
            补一句
          </button>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── 本页筛选 ─────────────────────────

function hasRecord(name: string) {
  return !!rowOf(name);
}
function isNeedsNote(name: string, own: boolean) {
  const r = rowOf(name);
  return own ? !r?.record.note : !!r && !r.record.note;
}

function matches(f: PageFilter, name: string, own: boolean): boolean {
  if (!f) return true;
  const r = rowOf(name);
  if (f === 'needs_note') return isNeedsNote(name, own);
  if (f === 'updates') return !!r?.update;
  if (f === 'review') return !!r && needsReview(r.record);
  if (f === 'mine') return !!r;
  const want = f.slice(4);
  const cat = r?.record.category ?? '';
  return cat === want || cat.startsWith(`${want}/`);
}

function applyFilter(items: Item[]) {
  const own = isOwnPage();
  for (const it of items) it.el.style.display = matches(filter, it.fullName, own) ? '' : 'none';
}

function setFilter(f: PageFilter) {
  filter = filter === f ? '' : f;
  applyFilter(findItems());
  renderBar();
}

// ───────────────────────── 概况面板 ─────────────────────────

function renderBar() {
  const frame = document.querySelector(FRAME);
  if (!frame) return;
  // 清理残留（例如扩展重载后旧实例留下的面板）
  for (const h of document.querySelectorAll(`[${BAR_MARK}]`)) if (h !== bar?.host) h.remove();
  bar ??= createShadowMount(BAR_MARK);
  if (!bar.host.isConnected || bar.host.nextElementSibling !== frame) frame.before(bar.host);

  const own = isOwnPage();
  const names = findItems().map((i) => i.fullName);
  render(<Overview names={names} own={own} owner={pageOwner()} />, bar.root);
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

function Overview({ names, own, owner }: { names: string[]; own: boolean; owner: string }) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [q, setQ] = useState('');
  const data = overview?.data ?? null;

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* 隐私模式等 */
    }
  };
  const search = (text: string) => void send({ type: 'OPEN_DASHBOARD', query: text.trim() || undefined });

  return (
    <div class={`sov${collapsed ? ' collapsed' : ''}`}>
      <div class="sov-head">
        <div class="sov-brand">
          <span class="sov-logo">⭐</span>
          <div class="sov-titles">
            <div class="sov-title">StarDesk</div>
            <div class="sov-sub">
              {own ? '整个收藏的概况 · 不只本页' : `正在看 @${owner} 的 Star 列表 · 下面是你自己的收藏`}
            </div>
          </div>
        </div>
        {collapsed && data && data.total > 0 && (
          <div class="sov-mini">
            <span>
              <b>{data.total.toLocaleString()}</b> 收藏
            </span>
            <span>
              <b>{data.needsNote.toLocaleString()}</b> 待补充
            </span>
            {data.updates > 0 && (
              <span>
                🔔 <b>{data.updates}</b>
              </span>
            )}
          </div>
        )}
        <form
          class="sov-search"
          onSubmit={(e) => {
            e.preventDefault();
            search(q);
          }}
        >
          <span class="sov-search-ico" aria-hidden="true">
            ⌕
          </span>
          <input
            type="search"
            value={q}
            placeholder="搜我的笔记 / 分类 / 标签，回车打开"
            onInput={(e) => setQ(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.isComposing) e.preventDefault();
            }}
          />
        </form>
        <button class="btn primary" type="button" onClick={() => search('')}>
          打开管理页 →
        </button>
        <button class="sov-toggle" type="button" title={collapsed ? '展开概况' : '收起概况'} aria-expanded={!collapsed} onClick={toggle}>
          <span class={`caret${collapsed ? '' : ' open'}`}>▾</span>
        </button>
      </div>

      {!collapsed && <OverviewBody data={data} error={overview?.error ?? ''} loading={!overview} onTag={(t) => search(`#${t}`)} />}

      <PageFilterBar names={names} own={own} />
    </div>
  );
}

function OverviewBody({ data, error, loading, onTag }: { data: StarsOverview | null; error: string; loading: boolean; onTag: (t: string) => void }) {
  if (loading) {
    return (
      <div class="sov-body">
        <div class="sov-tiles">
          {[0, 1, 2, 3, 4].map((i) => (
            <div class="sov-tile skeleton" key={i} />
          ))}
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div class="sov-body">
        <div class="sov-empty">读取收藏失败：{error || '未知错误'}。刷新页面重试，或打开管理页查看。</div>
      </div>
    );
  }
  if (data.total === 0) {
    return (
      <div class="sov-body">
        <div class="sov-empty">
          <div class="sov-empty-title">还没有收藏记录</div>
          <div>
            打开管理页，点 <b>「⇣ 导入历史 Star」</b>，一键拉取以前的全部 Star（带真实 Star 时间）。
            导入后这里会显示分类分布、常用标签和待补充的项目；之后每次 Star 都会弹出笔记框。
          </div>
          <button class="btn primary" type="button" onClick={() => void send({ type: 'OPEN_DASHBOARD' })}>
            去导入历史 Star →
          </button>
        </div>
      </div>
    );
  }

  const pct = data.total ? Math.round((data.noted / data.total) * 100) : 0;
  const tiles: { label: string; value: number; sub?: string; tone?: string; show?: boolean }[] = [
    { label: '总收藏', value: data.total, tone: 'accent' },
    { label: '已记笔记', value: data.noted, sub: `${pct}%` },
    { label: '✎ 待补充', value: data.needsNote, tone: data.needsNote ? 'warn' : '' },
    { label: '🔔 有新版本', value: data.updates, tone: data.updates ? 'ok' : '' },
    { label: '🤖 AI 待确认', value: data.needsReview, show: data.needsReview > 0 },
    { label: '一年未更新', value: data.stale },
    { label: '已归档', value: data.archived, show: data.archived > 0 },
    { label: '改过名', value: data.renamed, show: data.renamed > 0 },
  ];

  return (
    <div class="sov-body">
      <div class="sov-tiles">
        {tiles
          .filter((t) => t.show !== false)
          .map((t) => (
            <div class={`sov-tile${t.tone ? ` ${t.tone}` : ''}`} key={t.label}>
              <div class="sov-tile-label">{t.label}</div>
              <div class="sov-tile-num">
                {t.value.toLocaleString()}
                {t.sub && <span class="sov-tile-sub">{t.sub}</span>}
              </div>
              {t.label === '已记笔记' && (
                <div class="sov-progress">
                  <span style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>
          ))}
      </div>
      <div class="sov-grid">
        <CategoryDistribution data={data} />
        <section class="sov-sec">
          <div class="sov-sec-title">
            常用标签 <span class="muted">点击在管理页搜索</span>
          </div>
          {data.tags.length ? (
            <div class="chips">
              {data.tags.slice(0, 14).map(([t, n]) => (
                <button class="tag sov-tag" type="button" key={t} onClick={() => onTag(t)}>
                  {t}
                  <span class="sov-count">{n}</span>
                </button>
              ))}
            </div>
          ) : (
            <div class="muted small">还没有标签。编辑笔记时可以加标签，比如 #cli #在用。</div>
          )}
        </section>
      </div>
    </div>
  );
}

const SEGMENTS = 6;

/** 分类分布：顶层分类的分段条 + 图例（有子分类的可展开） */
function CategoryDistribution({ data }: { data: StarsOverview }) {
  const [open, setOpen] = useState<string | null>(null);
  const roots = data.categories;
  const shown = roots.slice(0, SEGMENTS);
  const rest = roots.slice(SEGMENTS);
  const restCount = rest.reduce((s, n) => s + n.count, 0);
  const total = data.total || 1;
  // 颜色全部由强调色派生：主色 → 第二色渐变，越往后越淡
  const color = (i: number) =>
    `color-mix(in srgb, color-mix(in srgb, var(--gsn-accent) ${100 - i * 16}%, var(--gsn-accent-2)) ${100 - i * 11}%, var(--gsn-surface))`;
  const segs = [
    ...shown.map((n, i) => ({ key: n.path, label: n.name, count: n.count, bg: color(i) })),
    ...(restCount ? [{ key: '__rest__', label: `其他 ${rest.length} 类`, count: restCount, bg: 'color-mix(in srgb, var(--gsn-muted) 45%, var(--gsn-surface))' }] : []),
    ...(data.uncategorized ? [{ key: '__none__', label: '未分类', count: data.uncategorized, bg: 'var(--gsn-border)' }] : []),
  ];
  const opened = roots.find((n) => n.path === open) ?? null;

  return (
    <section class="sov-sec">
      <div class="sov-sec-title">
        分类分布{' '}
        <span class="muted">
          {roots.length} 个顶层分类{data.uncategorized ? ` · 未分类 ${data.uncategorized}` : ''}
        </span>
      </div>
      {roots.length === 0 ? (
        <div class="muted small">还没有分类。给项目选个分类（如 后端/Go），这里就会显示分布。</div>
      ) : (
        <>
          <div class="sov-bar" role="img" aria-label="分类分布">
            {segs.map((s) => (
              <span key={s.key} style={{ flexGrow: s.count, background: s.bg }} title={`${s.label} ${s.count}（${Math.round((s.count / total) * 100)}%）`} />
            ))}
          </div>
          <div class="chips sov-legend">
            {shown.map((n, i) => (
              <CatChip key={n.path} node={n} dot={color(i)} open={open === n.path} onToggle={() => setOpen(open === n.path ? null : n.path)} />
            ))}
            {rest.map((n) => (
              <CatChip key={n.path} node={n} open={open === n.path} onToggle={() => setOpen(open === n.path ? null : n.path)} />
            ))}
          </div>
          {opened && opened.children.length > 0 && (
            <div class="sov-children">
              <span class="muted small">{opened.name} /</span>
              <ChildChips nodes={opened.children} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

function CatChip({ node, dot, open, onToggle }: { node: CategoryNode; dot?: string; open: boolean; onToggle: () => void }) {
  const expandable = node.children.length > 0;
  return (
    <button
      type="button"
      class={`chip sov-cat${open ? ' on' : ''}${expandable ? '' : ' static'}`}
      onClick={expandable ? onToggle : undefined}
      title={expandable ? `展开 ${node.name} 的子分类` : node.path}
    >
      {dot && <i class="sov-dot" style={{ background: dot }} />}
      {node.name}
      <span class="sov-count">{node.count}</span>
      {expandable && <span class={`caret small${open ? ' open' : ''}`}>▾</span>}
    </button>
  );
}

function ChildChips({ nodes }: { nodes: CategoryNode[] }) {
  return (
    <>
      {nodes.map((c) => (
        <span key={c.path} class="sov-child">
          <span class="chip static">
            {catLabel(c.path.split('/').slice(1).join('/'))}
            <span class="sov-count">{c.count}</span>
          </span>
          {c.children.length > 0 && <ChildChips nodes={c.children} />}
        </span>
      ))}
    </>
  );
}

function PageFilterBar({ names, own }: { names: string[]; own: boolean }) {
  const total = names.length;
  const count = (f: PageFilter) => names.filter((n) => matches(f, n, own)).length;
  const mine = names.filter(hasRecord).length;
  const needs = count('needs_note');
  const updates = count('updates');
  const review = count('review');

  // 本页出现的分类（顶层；选中某个顶层时再列出它在本页的子分类）
  const cats = new Map<string, number>();
  const subs = new Map<string, number>();
  const selCat = filter.startsWith('cat:') ? filter.slice(4) : '';
  const selTop = selCat ? topOf(selCat) : '';
  for (const n of names) {
    const c = rowOf(n)?.record.category;
    if (!c) continue;
    cats.set(topOf(c), (cats.get(topOf(c)) ?? 0) + 1);
    if (selTop && c.startsWith(`${selTop}/`)) subs.set(c, (subs.get(c) ?? 0) + 1);
  }
  const catList = [...cats.entries()].sort((a, b) => b[1] - a[1]);
  const subList = [...subs.entries()].sort((a, b) => b[1] - a[1]);
  const visible = filter ? count(filter) : total;

  const chip = (f: PageFilter, label: string, n: number, extra = '', on = filter === f) => (
    <button key={f} type="button" class={`chip${on ? ' on' : ''}${extra}`} onClick={() => setFilter(f)}>
      {label}
      <span class="sov-count">{n}</span>
    </button>
  );

  return (
    <div class="sov-filter">
      <span class="sov-filter-label">只看本页</span>
      <div class="chips">
        <button type="button" class={`chip${filter === '' ? ' on' : ''}`} onClick={() => setFilter('')}>
          全部<span class="sov-count">{total}</span>
        </button>
        {!own && chip('mine', '⭐ 我收藏过', mine)}
        {(needs > 0 || filter === 'needs_note') && chip('needs_note', '✎ 待补充', needs, ' dashed')}
        {(updates > 0 || filter === 'updates') && chip('updates', '🔔 有新版本', updates)}
        {(review > 0 || filter === 'review') && chip('review', '🤖 AI 待确认', review)}
        {catList.length > 0 && <span class="sov-sep" />}
        {catList.map(([c, n]) => chip(`cat:${c}`, c, n, '', selTop === c))}
        {subList.length > 0 && <span class="sov-sep" />}
        {subList.map(([c, n]) => chip(`cat:${c}`, catLabel(c.slice(selTop.length + 1)), n, ' sub'))}
      </div>
      {filter && (
        <span class="sov-visible">
          显示 {visible} / {total}
          <button class="link" type="button" onClick={() => setFilter('')}>
            清除
          </button>
        </span>
      )}
    </div>
  );
}

export function cleanupStarsPage() {
  if (bar) {
    render(null, bar.root);
    bar.host.remove();
  }
  bar = null;
  filter = '';
  // 离开 stars 页：下次进来重新读取（期间可能在别处改过笔记）
  rows.clear();
}
