/**
 * 页面级积木：品牌、统计、操作按钮、外观面板、搜索、排序/状态下拉、已选筛选条件、空状态、加载更多。
 */
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_FILTER, describeFilter, type SortKey, type StatusFilter, type View } from '@/core/filters';
import { UNCATEGORIZED as UNCATEGORIZED_LABEL, platformLabel } from '@/core/model';
import { PlatformBadge } from '@/ui/PlatformBadge';
import { ACCENTS } from '@/ui/accents';
import type { Mode } from '@/ui/appearance';
import {
  IconFilter,
  IconMonitor,
  IconPin,
  IconMoon,
  IconSearch,
  IconSettings,
  IconSort,
  IconSun,
  IconSync,
} from '@/ui/icons';
import { Select } from '@/ui/Select';
import { UpdateSteps, reloadExtension, zipUrl } from '@/ui/UpdateSteps';
import { useDashboard } from './context';
import { LayoutThumb } from './thumbs';

/** 左上角：图标 + 项目名，旁边是 Star / Fork 切换。title 仅为兼容旧主题保留，不再显示 */
export function Brand(_props: { title?: string }) {
  const { kind, setKind } = useDashboard();
  return (
    <div class="brand">
      <button class="logo logo-link" type="button" title="回到 Star 收藏" onClick={() => setKind('stars')}>
        {kind === 'forks' ? '⑂' : '★'}
      </button>
      StarDesk
      <KindSwitch />
    </div>
  );
}

/** Star 收藏 / 我的 Fork 切换（同一套主题、配色） */
export function KindSwitch() {
  const { kind, setKind } = useDashboard();
  return (
    <span class="kind-switch" role="tablist">
      <button class={kind === 'stars' ? 'on' : ''} role="tab" aria-selected={kind === 'stars'} onClick={() => setKind('stars')}>
        ★ Star
      </button>
      <button class={kind === 'forks' ? 'on' : ''} role="tab" aria-selected={kind === 'forks'} onClick={() => setKind('forks')}>
        ⑂ Fork
      </button>
    </span>
  );
}

export const FORK_VIEW_META: [View, string, string][] = [
  ['all', '⑂', '全部 Fork'],
  ['changed', '✍', '有自己的改动'],
  ['behind', '⬇', '落后上游'],
  ['untouched', '○', '从未修改'],
  ['upstream_archived', '🗄', '上游已归档'],
  ['unknown', '?', '无法对比'],
];

export const VIEW_META: [View, string, string][] = [
  ['all', '📚', '全部'],
  ['needs_note', '✎', '待补充'],
  ['needs_review', '🤖', 'AI 待确认'],
  ['updates', '🔔', '有新版本'],
  ['stale', '💤', '一年未更新'],
  ['archived', '🗄', '已归档'],
  ['renamed', '🔀', '改过名'],
];

/** 顶部统计胶囊，点击切换到对应视图 */
export function Stats() {
  const { facets, setFilter, prefs, kind } = useDashboard();
  if (!prefs.showStats) return null;
  const v = facets.views;
  const go = (view: View) => setFilter({ view, category: '', tag: '', language: '' });
  if (kind === 'forks')
    return (
      <div class="stats">
        <span class="stat" onClick={() => go('all')}>
          <b>{facets.total}</b> 个 Fork
        </span>
        {v.changed > 0 && (
          <span class="stat ai" onClick={() => go('changed')}>
            ✍ {v.changed} 个有自己的改动
          </span>
        )}
        {v.behind > 0 && (
          <span class="stat warn" onClick={() => go('behind')}>
            ⬇ {v.behind} 个落后上游
          </span>
        )}
        {v.untouched > 0 && (
          <span class="stat" onClick={() => go('untouched')}>
            ○ {v.untouched} 个从未修改
          </span>
        )}
      </div>
    );
  return (
    <div class="stats">
      <span class="stat" onClick={() => go('all')}>
        <b>{facets.total}</b> 个项目
      </span>
      {v.updates > 0 && (
        <span class="stat good" onClick={() => go('updates')}>
          🔔 {v.updates} 个有新版本
        </span>
      )}
      {v.needs_note > 0 && (
        <span class="stat warn" onClick={() => go('needs_note')}>
          ✎ {v.needs_note} 个待补充
        </span>
      )}
      {v.needs_review > 0 && (
        <span class="stat ai" onClick={() => go('needs_review')}>
          🤖 {v.needs_review} 个待确认
        </span>
      )}
      {v.stale > 0 && (
        <span class="stat" onClick={() => go('stale')}>
          💤 {v.stale} 个一年未更新
        </span>
      )}
    </div>
  );
}

/** @deprecated 同步状态已并入 ActionButtons，保留导出以兼容第三方主题 */
export function SyncState() {
  return null;
}

/** 顶栏右侧：更新提醒 + 同步状态（点击立即同步）+ 设置。导入、导出、快捷键说明都在设置页 */
export function ActionButtons({ labels = true }: { labels?: boolean }) {
  const { sync, kind, forks } = useDashboard();
  if (kind === 'forks') {
    const text = forks.progress
      ? `检查中 ${forks.progress.done}/${forks.progress.total || '…'}`
      : forks.error
        ? '⚠ 检查失败'
        : forks.scannedAt
          ? `✓ ${new Date(forks.scannedAt).toLocaleDateString()} 检查`
          : '检查 Fork';
    return (
      <>
        <UpdateNotice />
        <button
          class={`btn sync-btn${forks.error ? ' err' : ''}${labels ? '' : ' icon-only'}`}
          onClick={forks.rescan}
          disabled={!forks.configured || !!forks.progress}
          title={forks.error ? `${forks.error}（点击重试）` : '重新检查和上游的差异'}
        >
          <IconSync size={14} />
          {labels && <span class="sync-text">{text}</span>}
        </button>
        <a class="btn icon-only" href="/options.html#forks" title="设置：Fork 令牌（私有 Fork、一键同步上游）">
          <IconSettings size={15} />
        </a>
      </>
    );
  }
  return (
    <>
      <UpdateNotice />
      <button
        class={`btn sync-btn${sync.error ? ' err' : ''}${labels ? '' : ' icon-only'}`}
        onClick={sync.run}
        disabled={!sync.configured}
        title={`${sync.text}（点击立即同步）`}
      >
        <IconSync size={14} />
        {labels && <span class="sync-text">{sync.text}</span>}
      </button>
      <a class="btn icon-only" href="/options.html" title="设置：同步、导入导出、界面偏好、AI 整理">
        <IconSettings size={15} />
      </a>
    </>
  );
}

/** 小提示胶囊：插件有新版本 / 代码更新了但插件还没重新加载。点开看说明 */
export function UpdateNotice() {
  const { notice } = useDashboard();
  const [open, setOpen] = useState<'ext' | 'stale' | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(null), !!open);
  if (!notice.ext && !notice.stale) return null;
  return (
    <div class="menu" ref={ref}>
      {notice.ext ? (
        <button class="notice-pill new" onClick={() => setOpen(open ? null : 'ext')} title="StarDesk 有新版本">
          ✨ 新版本 v{notice.ext.latest}
        </button>
      ) : (
        <button class="notice-pill stale" onClick={() => setOpen(open ? null : 'stale')} title="插件需要重新加载">
          ⟳ 需要重新加载
        </button>
      )}
      {open === 'ext' && notice.ext && (
        <div class="menu-pop notice-pop">
          <b>StarDesk v{notice.ext.latest} 已发布</b>
          {notice.ext.notes && <pre class="notice-notes">{notice.ext.notes.replace(/[#*`]/g, '').trim().slice(0, 600)}</pre>}
          <UpdateSteps />
          <div class="row">
            <a class="btn" href={notice.ext.url} target="_blank" rel="noopener noreferrer">
              发布说明 ↗
            </a>
            <a class="btn ghost" href={zipUrl(notice.ext.latest)} target="_blank" rel="noopener noreferrer" title="不想用命令：下载 zip，解压覆盖原来的插件文件夹，再点「重新加载插件」">
              手动下载 zip
            </a>
            <button class="btn ghost" onClick={() => (notice.dismiss('ext'), setOpen(null))}>
              这个版本不再提醒
            </button>
          </div>
        </div>
      )}
      {open === 'stale' && (
        <div class="menu-pop notice-pop">
          <b>插件需要重新加载</b>
          <p class="muted small">
            管理页已经是最新代码，但 GitHub 页面上的弹窗、卡片、stars 页面和后台同步还在运行旧版本（Chrome 只在重新加载插件时更新它们）。
          </p>
          <div class="row" style="margin-top:8px">
            <button class="btn primary" onClick={() => void reloadExtension('dashboard')}>
              ⟳ 重新加载插件
            </button>
            <button class="btn ghost" onClick={() => (notice.dismiss('stale'), setOpen(null))}>
              知道了
            </button>
          </div>
          <p class="muted small">重新加载后，再刷新一下已打开的项目页。</p>
        </div>
      )}
    </div>
  );
}

/** 搜索与筛选栏「吸顶」开关（同设置页里的选项） */
export function StickyToggle() {
  const { prefs, setPrefs } = useDashboard();
  return (
    <button
      class={`btn icon-only pin${prefs.stickyToolbar ? ' on' : ''}`}
      title={prefs.stickyToolbar ? '筛选栏已吸顶，点击取消' : '让筛选栏在滚动时吸顶'}
      onClick={() => setPrefs({ stickyToolbar: !prefs.stickyToolbar })}
    >
      <IconPin size={14} />
    </button>
  );
}

function useClickOutside(ref: { current: HTMLElement | null }, close: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const on = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', on);
    return () => document.removeEventListener('mousedown', on);
  }, [active]);
}

export function ModeSwitch() {
  const { appearance } = useDashboard();
  const items: [Mode, preact.JSX.Element, string][] = [
    ['auto', <IconMonitor size={14} />, '跟随系统'],
    ['light', <IconSun size={14} />, '浅色'],
    ['dark', <IconMoon size={14} />, '深色'],
  ];
  return (
    <div class="mode-seg" role="radiogroup" title="明暗模式">
      {items.map(([m, icon, label]) => (
        <button key={m} class={appearance.mode === m ? 'on' : ''} title={label} role="radio" aria-checked={appearance.mode === m} onClick={() => appearance.setMode(m)}>
          {icon}
        </button>
      ))}
    </div>
  );
}

/** 外观：右侧滑出面板，排版主题（带缩略图）+ 配色 + 明暗。日常换风格都在这里，和「设置」分开 */
export function AppearanceMenu() {
  const { appearance } = useDashboard();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  const modes: [Mode, preact.JSX.Element, string][] = [
    ['auto', <IconMonitor size={18} />, '跟随系统'],
    ['light', <IconSun size={18} />, '浅色'],
    ['dark', <IconMoon size={18} />, '深色'],
  ];
  return (
    <>
      <button class="btn" onClick={() => setOpen(true)} title="外观：排版主题、配色、明暗（v 快速切换排版）">
        <span class="swatch-dot" />
        外观
      </button>
      {open &&
        createPortal(
        // 挂到 body 上：顶栏的 backdrop-filter 会把 fixed 定位的子元素困在顶栏里
        <div class="sheet-mask gsn-root" data-theme={document.documentElement.dataset.mode} onClick={() => setOpen(false)}>
          <aside class="sheet" onClick={(e) => e.stopPropagation()}>
            <header class="sheet-head">
              <b>外观</b>
              <span class="muted small">只影响「我的收藏」页面；配色也会用到 GitHub 页面上的弹窗和卡片</span>
              <button class="btn icon-only" onClick={() => setOpen(false)} title="关闭 (Esc)">
                ✕
              </button>
            </header>
            <div class="sheet-body">
              <div class="ap-title">排版主题</div>
              <div class="ap-grid">
                {appearance.layouts.map((t) => (
                  <button key={t.id} class={`ap-card${appearance.layout === t.id ? ' on' : ''}`} onClick={() => appearance.setLayout(t.id)}>
                    <LayoutThumb id={t.id} icon={t.icon} />
                    <span class="ap-card-name">
                      {t.icon} {t.name}
                    </span>
                    <span class="ap-card-desc">{t.description}</span>
                  </button>
                ))}
              </div>
              <div class="ap-title">配色</div>
              <div class="ap-colors">
                {ACCENTS.map((a) => (
                  <button key={a.id} class={`ap-color${appearance.accent === a.id ? ' on' : ''}`} onClick={() => appearance.setAccent(a.id)}>
                    <span class="ap-color-dot" style={{ background: `linear-gradient(135deg, ${a.light[0]}, ${a.light[1]})` }} />
                    {a.name}
                  </button>
                ))}
              </div>
              <div class="ap-title">明暗</div>
              <div class="ap-modes">
                {modes.map(([m, icon, label]) => (
                  <button key={m} class={`ap-mode${appearance.mode === m ? ' on' : ''}`} onClick={() => appearance.setMode(m)}>
                    {icon}
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>,
          document.body,
        )}
    </>
  );
}

export function SearchBox({ size = 'normal', placeholder }: { size?: 'normal' | 'large'; placeholder?: string }) {
  const { filter, setFilter, searchRef } = useDashboard();
  return (
    <label class={`search${size === 'large' ? ' large' : ''}`}>
      <IconSearch size={size === 'large' ? 20 : 15} />
      <input
        ref={(el) => {
          searchRef.current = el;
        }}
        value={filter.q}
        placeholder={placeholder ?? '搜索名称、笔记、标签、topics…（空格分隔多个词）'}
        onInput={(e) => setFilter({ q: e.currentTarget.value })}
      />
      <kbd>/</kbd>
    </label>
  );
}

export function SortSelect() {
  const { filter, setFilter } = useDashboard();
  return (
    <Select<SortKey>
      value={filter.sort}
      prefix={<IconSort size={14} />}
      title="排序"
      onChange={(sort) => setFilter({ sort })}
      options={[
        { value: 'starred', label: 'Star 时间' },
        { value: 'updated', label: '笔记修改时间' },
        { value: 'stars', label: 'Star 数' },
        { value: 'pushed', label: '最近提交' },
        { value: 'name', label: '名称' },
      ]}
    />
  );
}

export function StatusSelect() {
  const { filter, setFilter, kind } = useDashboard();
  // Fork 模式不按 Star 状态筛选
  if (kind === 'forks') return null;
  return (
    <Select<StatusFilter>
      value={filter.status}
      prefix={<IconFilter size={14} />}
      title="状态"
      onChange={(status) => setFilter({ status })}
      options={[
        { value: 'active', label: '已 Star / Fork' },
        { value: 'starred', label: '仅已 Star' },
        { value: 'forked', label: '仅 Fork' },
        { value: 'unstarred', label: '已取消 Star' },
        { value: 'all', label: '全部状态' },
      ]}
    />
  );
}

/** 已选筛选条件，可逐个移除 */
export function ActiveFilters() {
  const { filter, setFilter, clearFilter, total } = useDashboard();
  const chip = (label: string, clear: Parameters<typeof setFilter>[0]) => (
    <span class="chip on static" key={label}>
      {label}
      <span class="x" onClick={() => setFilter(clear)}>
        ×
      </span>
    </span>
  );
  const items = [
    filter.view !== 'all' && chip(describeFilter({ ...DEFAULT_FILTER, view: filter.view }), { view: 'all' }),
    filter.category && chip(`📂 ${filter.category.replace(/\//g, ' / ')}`, { category: '' }),
    filter.tag && chip(`#${filter.tag}`, { tag: '' }),
    filter.language && chip(filter.language, { language: '' }),
    filter.platform && chip(platformLabel(filter.platform), { platform: '' }),
    filter.q && chip(`🔍 ${filter.q}`, { q: '' }),
  ].filter(Boolean);
  return (
    <div class="active-filters">
      <span class="muted">共 {total} 个</span>
      {items}
      {items.length > 0 && (
        <span class="link" onClick={clearFilter}>
          清除全部
        </span>
      )}
    </div>
  );
}

export function ConfigBanner() {
  const { sync } = useDashboard();
  if (sync.configured) return null;
  return (
    <div class="glass config-banner">
      还没有配置笔记仓库，笔记目前只保存在本机。<a href="/options.html">去设置 →</a>
    </div>
  );
}

export function EmptyState() {
  const { allRows, actions, kind, forks } = useDashboard();
  if (kind === 'forks')
    return (
      <div class="glass empty-state">
        <div class="big">⑂</div>
        {!forks.configured ? (
          <>
            <p>先在设置页配置 GitHub 令牌：公开的 Fork 用它就能读取，不需要额外授权。</p>
            <a class="btn primary" href="/options.html">
              去设置
            </a>
          </>
        ) : forks.progress ? (
          <p>正在检查你的 Fork 和上游的差异… {forks.progress.total ? `${forks.progress.done}/${forks.progress.total}` : ''}</p>
        ) : forks.error ? (
          <>
            <p>检查失败：{forks.error}</p>
            <button class="btn primary" onClick={forks.rescan}>
              重试
            </button>
          </>
        ) : allRows.length ? (
          '没有匹配的 Fork'
        ) : forks.scannedAt ? (
          <p>你名下还没有{forks.scope === 'public' ? '公开的 ' : ' '}Fork。</p>
        ) : (
          <button class="btn primary" onClick={forks.rescan}>
            检查我的 Fork
          </button>
        )}
      </div>
    );
  return (
    <div class="glass empty-state">
      <div class="big">{allRows.length ? '🔍' : '⭐'}</div>
      {allRows.length ? (
        '没有匹配的项目'
      ) : (
        <>
          <p>还没有记录。去 GitHub 上 Star 一个项目，或者一键导入以前的全部 Star。</p>
          <button class="btn primary" onClick={actions.importStars}>
            导入历史 Star
          </button>
        </>
      )}
    </div>
  );
}

export function LoadMore() {
  const { hasMore, loadMore, rows, total } = useDashboard();
  if (!hasMore) return null;
  return (
    <button class="btn load-more" onClick={loadMore}>
      再显示 {Math.min(120, total - rows.length)} 个（共 {total}）
    </button>
  );
}

const indent = (depth: number) => '　'.repeat(depth);

/**
 * 紧凑筛选条：视图 / 分类（多级）/ 标签 / 语言 / 排序 / 状态，都是下拉。
 * 没有侧栏的主题用它保证筛选能力完整。
 */
/** 平台筛选（收藏里只有一个平台时不显示） */
export function PlatformSelect() {
  const { facets, filter, setFilter } = useDashboard();
  if (facets.platforms.length < 2) return null;
  return (
    <Select<string>
      value={filter.platform ?? ''}
      title="平台"
      onChange={(platform) => setFilter({ platform })}
      options={[
        { value: '', label: '全部平台' },
        ...facets.platforms.map(([p, n]) => ({ value: p, label: `${platformLabel(p)} · ${n}`, icon: <PlatformBadge platform={p} size={16} /> })),
      ]}
    />
  );
}

export function FilterBar({
  show = ['view', 'category', 'tag', 'language', 'platform', 'sort', 'status'],
}: {
  show?: ('view' | 'category' | 'tag' | 'language' | 'platform' | 'sort' | 'status')[];
}) {
  const { facets, filter, setFilter, viewMeta } = useDashboard();
  const has = (k: (typeof show)[number]) => show.includes(k);
  return (
    <div class="filter-bar">
      {has('view') && (
        <Select<View>
          value={filter.view}
          prefix="视图"
          onChange={(view) => setFilter({ view })}
          options={viewMeta.filter(([v]) => v === 'all' || facets.views[v] > 0 || filter.view === v).map(([v, icon, label]) => ({
            value: v,
            label: `${icon} ${label} · ${facets.views[v]}`,
          }))}
        />
      )}
      {has('category') && (
        <Select<string>
          value={filter.category}
          prefix="分类"
          width={260}
          onChange={(category) => setFilter({ category })}
          options={[
            { value: '', label: `全部分类` },
            ...facets.categories.map((c) => ({
              value: c.path,
              label: `${indent(c.depth)}${c.path === UNCATEGORIZED_LABEL ? '未分类' : c.path.split('/').pop()} · ${c.count}`,
            })),
          ]}
        />
      )}
      {has('tag') && (
        <Select<string>
          value={filter.tag}
          prefix="标签"
          onChange={(tag) => setFilter({ tag })}
          options={[
            { value: '', label: facets.tags.length ? '全部标签' : '还没有标签' },
            ...facets.tags.map(([t, n]) => ({ value: t, label: `#${t} · ${n}` })),
          ]}
        />
      )}
      {has('language') && (
        <Select<string>
          value={filter.language}
          prefix="语言"
          onChange={(language) => setFilter({ language })}
          options={[{ value: '', label: '全部语言' }, ...facets.languages.map(([l, n]) => ({ value: l, label: `${l} · ${n}` }))]}
        />
      )}
      {has('platform') && facets.platforms.length > 1 && <PlatformSelect />}
      {has('sort') && <SortSelect />}
      {has('status') && <StatusSelect />}
    </div>
  );
}
