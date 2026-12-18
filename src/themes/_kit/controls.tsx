/**
 * 页面级积木：品牌、统计、操作按钮、外观面板、搜索、排序/状态下拉、已选筛选条件、空状态、加载更多。
 */
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_FILTER, describeFilter, type SortKey, type StatusFilter, type View } from '@/core/filters';
import { UNCATEGORIZED as UNCATEGORIZED_LABEL } from '@/core/model';
import { ACCENTS } from '@/ui/accents';
import type { Mode } from '@/ui/appearance';
import {
  IconChevron,
  IconDownload,
  IconExport,
  IconFilter,
  IconKeyboard,
  IconMonitor,
  IconMoon,
  IconSearch,
  IconSettings,
  IconSort,
  IconSun,
  IconSync,
} from '@/ui/icons';
import { Select } from '@/ui/Select';
import { useDashboard } from './context';
import { LayoutThumb } from './thumbs';

export function Brand({ title = '我的 GitHub 收藏' }: { title?: string }) {
  return (
    <div class="brand">
      <span class="logo">★</span>
      {title}
    </div>
  );
}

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
  const { facets, setFilter } = useDashboard();
  const v = facets.views;
  const go = (view: View) => setFilter({ view, category: '', tag: '', language: '' });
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

export function SyncState() {
  const { sync } = useDashboard();
  return <span class={`sync-state${sync.error ? ' err' : ''}`}>{sync.text}</span>;
}

/** 同步 / 导入 / 导出 / 设置 / 快捷键 */
export function ActionButtons({ labels = true }: { labels?: boolean }) {
  const { sync, actions } = useDashboard();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setMenu(false), menu);
  return (
    <>
      <button class={`btn${labels ? '' : ' icon-only'}`} onClick={sync.run} disabled={!sync.configured} title="同步：拉取 AI 整理的结果并推送本地修改">
        <IconSync size={14} />
        {labels && '同步'}
      </button>
      <button class={`btn${labels ? '' : ' icon-only'}`} onClick={actions.importStars} title="导入历史 Star">
        <IconDownload size={14} />
        {labels && '导入历史 Star'}
      </button>
      <div class="menu" ref={ref}>
        <button class={`btn${labels ? '' : ' icon-only'}`} onClick={() => setMenu((m) => !m)} title="导出">
          <IconExport size={14} />
          {labels && (
            <>
              导出
              <IconChevron size={12} />
            </>
          )}
        </button>
        {menu && (
          <div class="menu-pop">
            <button onClick={() => (setMenu(false), actions.exportAs('md'))}>📝 Markdown（按分类整理）</button>
            <button onClick={() => (setMenu(false), actions.exportAs('json'))}>🗂 JSON（完整备份）</button>
          </div>
        )}
      </div>
      <a class="btn icon-only" href="/options.html" title="设置">
        <IconSettings size={15} />
      </a>
      <button class="btn icon-only" onClick={actions.showHelp} title="快捷键 (?)">
        <IconKeyboard size={15} />
      </button>
    </>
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
  const { filter, setFilter } = useDashboard();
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
      还没有配置私密仓库，笔记目前只保存在本机。<a href="/options.html">去设置 →</a>
    </div>
  );
}

export function EmptyState() {
  const { allRows, actions } = useDashboard();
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
export function FilterBar({ show = ['view', 'category', 'tag', 'language', 'sort', 'status'] }: { show?: ('view' | 'category' | 'tag' | 'language' | 'sort' | 'status')[] }) {
  const { facets, filter, setFilter } = useDashboard();
  const has = (k: (typeof show)[number]) => show.includes(k);
  return (
    <div class="filter-bar">
      {has('view') && (
        <Select<View>
          value={filter.view}
          prefix="视图"
          onChange={(view) => setFilter({ view })}
          options={VIEW_META.filter(([v]) => v === 'all' || facets.views[v] > 0 || filter.view === v).map(([v, icon, label]) => ({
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
      {has('sort') && <SortSelect />}
      {has('status') && <StatusSelect />}
    </div>
  );
}
