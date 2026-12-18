/**
 * 导航积木：视图、智能分类、多级分类树、标签云、语言。
 */
import { useState } from 'preact/hooks';
import { UNCATEGORIZED, platformLabel } from '@/core/model';
import { PlatformBadge } from '@/ui/PlatformBadge';
import { IconChevron } from '@/ui/icons';
import { langColor } from '@/ui/lang-colors';
import { useDashboard } from './context';
import { VIEW_META } from './controls';

export function ViewNav({ hideEmpty = true }: { hideEmpty?: boolean }) {
  const { facets, filter, setFilter } = useDashboard();
  const plain = !filter.category && !filter.tag && !filter.language;
  return (
    <>
      {VIEW_META.filter(([v]) => v === 'all' || !hideEmpty || facets.views[v] > 0 || filter.view === v).map(([v, icon, label]) => (
        <div
          key={v}
          class={`nav${filter.view === v && plain ? ' on' : ''}`}
          onClick={() => setFilter({ view: v, category: '', tag: '', language: '' })}
        >
          <span class="nav-icon">{icon}</span>
          {label}
          <span class="n">{facets.views[v]}</span>
        </div>
      ))}
    </>
  );
}

export function SavedViews() {
  const { savedViews, saveView, removeView, setFilter } = useDashboard();
  return (
    <>
      <h4>
        智能分类
        <span class="link" title="把当前筛选条件保存下来" onClick={saveView}>
          ＋ 保存当前
        </span>
      </h4>
      {!savedViews.length && <div class="muted small side-hint">把常用的筛选（比如「在用的 Go 项目」）存下来</div>}
      {savedViews.map((v) => (
        <div key={v.id} class="nav" onClick={() => setFilter({ ...v.filter })}>
          <span class="nav-icon">✨</span>
          {v.name}
          <span
            class="del"
            title="删除"
            onClick={(e) => {
              e.stopPropagation();
              removeView(v.id);
            }}
          >
            ×
          </span>
        </div>
      ))}
    </>
  );
}

const COLLAPSE_KEY = 'gsn-cat-collapsed';

/** 多级分类树：点名称筛选（含子分类），点箭头展开/收起；数量包含子分类 */
export function CategoryTree() {
  const { facets, filter, setFilter } = useDashboard();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '[]')));
  const toggle = (path: string) => {
    const next = new Set(collapsed);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setCollapsed(next);
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...next]));
  };
  const paths = facets.categories.map((c) => c.path);
  const hasChildren = (p: string) => paths.some((x) => x.startsWith(`${p}/`));
  const hidden = (p: string) => {
    const parts = p.split('/');
    for (let i = 1; i < parts.length; i++) if (collapsed.has(parts.slice(0, i).join('/'))) return true;
    return false;
  };

  return (
    <div class="cat-tree">
      {facets.categories
        .filter((c) => !hidden(c.path))
        .map((c) => {
          const kids = c.path !== UNCATEGORIZED && hasChildren(c.path);
          return (
            <div
              key={c.path}
              class={`nav${filter.category === c.path ? ' on' : ''}`}
              style={{ paddingLeft: `${6 + c.depth * 16}px` }}
              onClick={() => setFilter({ category: filter.category === c.path ? '' : c.path })}
            >
              <span
                class={`tree-toggle${kids ? '' : ' leaf'}${collapsed.has(c.path) ? ' closed' : ''}`}
                onClick={(e) => {
                  if (!kids) return;
                  e.stopPropagation();
                  toggle(c.path);
                }}
              >
                {kids ? <IconChevron size={12} /> : <span class="tree-dot" />}
              </span>
              {c.path === UNCATEGORIZED ? '未分类' : c.path.split('/').pop()}
              <span class="n">{c.count}</span>
            </div>
          );
        })}
    </div>
  );
}

export function TagCloud({ max = 30 }: { max?: number }) {
  const { facets, filter, setFilter } = useDashboard();
  if (!facets.tags.length) return <div class="muted empty-hint">还没有标签。编辑笔记时可以加，或者让 AI 帮你打。</div>;
  return (
    <div class="chips">
      {facets.tags.slice(0, max).map(([t, n]) => (
        <button key={t} class={`chip${filter.tag === t ? ' on' : ''}`} onClick={() => setFilter({ tag: filter.tag === t ? '' : t })}>
          {t} <span class="chip-n">{n}</span>
        </button>
      ))}
    </div>
  );
}

export function LanguageList({ max = 12 }: { max?: number }) {
  const { facets, filter, setFilter } = useDashboard();
  return (
    <>
      {facets.languages.slice(0, max).map(([l, n]) => (
        <div key={l} class={`nav${filter.language === l ? ' on' : ''}`} onClick={() => setFilter({ language: filter.language === l ? '' : l })}>
          <span class="nav-icon">
            <span class="lang-dot" style={{ background: langColor(l) }} />
          </span>
          {l}
          <span class="n">{n}</span>
        </div>
      ))}
    </>
  );
}

/** 平台列表（只有一个平台时不显示） */
export function PlatformList() {
  const { facets, filter, setFilter } = useDashboard();
  if (facets.platforms.length < 2) return null;
  return (
    <>
      <h4>平台</h4>
      {facets.platforms.map(([p, n]) => (
        <div key={p} class={`nav${filter.platform === p ? ' on' : ''}`} onClick={() => setFilter({ platform: filter.platform === p ? '' : p })}>
          <span class="nav-icon">
            <PlatformBadge platform={p} size={16} />
          </span>
          {platformLabel(p)}
          <span class="n">{n}</span>
        </div>
      ))}
    </>
  );
}

/** 完整侧栏：视图 / 智能分类 / 平台 / 分类树 / 标签 / 语言 */
export function Sidebar({ class: cls = '' }: { class?: string }) {
  const { facets } = useDashboard();
  return (
    <aside class={`side glass ${cls}`}>
      <h4>视图</h4>
      <ViewNav />
      <SavedViews />
      <PlatformList />
      <h4>分类</h4>
      <CategoryTree />
      <h4>标签</h4>
      <TagCloud />
      {facets.languages.length > 0 && (
        <>
          <h4>语言</h4>
          <LanguageList />
        </>
      )}
    </aside>
  );
}
