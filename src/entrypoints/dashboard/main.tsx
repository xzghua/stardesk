/**
 * 管理页控制器：负责数据、筛选、同步、快捷键和弹层；页面长什么样完全交给 src/themes/<id>/ 里的主题。
 */
import { liveQuery } from 'dexie';
import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { db, stripLocal, type LiveRow } from '@/core/db';
import { buildExportJson } from '@/core/export';
import { DEFAULT_FILTER, applyFilter, buildForkRows, buildRows, describeFilter, facets, type Filter } from '@/core/filters';
import { send, type Taxonomy } from '@/core/messages';
import type { RepoRecord } from '@/core/model';
import { buildReadme } from '@/core/readme';
import { getSettings } from '@/core/settings';
import { errMsg, importStars, type ImportProgress, type SyncResult } from '@/core/sync';
import { DashCtx, type DashboardCtx, type DetailTab, type SavedView } from '@/themes/_kit/context';
import { THEMES, findTheme } from '@/themes/registry';
import type { ExtUpdate } from '@/core/project';
import { useAccent, useMode } from '@/ui/appearance';
import { usePrefs } from '@/ui/prefs';
import '@/ui/pages.css';
import { widgetCss } from '@/ui/widget-css';
import { Drawer } from './Drawer';
import { useForks } from './useForks';
import { FORK_VIEW_META, VIEW_META } from '@/themes/_kit/controls';
import './dashboard.css';
import { rowId, repoUrl } from '@/core/model';

document.head.append(Object.assign(document.createElement('style'), { textContent: widgetCss }));

const PAGE = 120;

function useLive<T>(query: () => Promise<T>, initial: T): T {
  const [v, setV] = useState(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setV, error: console.error });
    return () => sub.unsubscribe();
  }, []);
  return v;
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function App() {
  const records = useLive(async () => (await db.repos.toArray()).map(stripLocal), [] as RepoRecord[]);
  const lives = useLive(() => db.live.toArray(), [] as LiveRow[]);
  const pending = useLive(() => db.outbox.count(), 0);
  const syncInfo = useLive(
    async () => ({
      at: (await db.kv.get('lastSyncAt'))?.v as string | undefined,
      error: (await db.kv.get('lastSyncError'))?.v as string | null | undefined,
    }),
    { at: undefined, error: undefined } as { at?: string; error?: string | null },
  );

  const [kind, setKindState] = useState<'stars' | 'forks'>(() => (location.hash.includes('forks') ? 'forks' : 'stars'));
  const forks = useForks(kind === 'forks');
  const [filter, setFilterState] = useState<Filter>(() => {
    const q = new URLSearchParams(location.hash.slice(1)).get('q');
    return { ...DEFAULT_FILTER, q: q ?? '' };
  });
  const [layoutId, setLayoutId] = useState(() => localStorage.getItem('gsn-layout'));
  const theme = findTheme(layoutId);
  const [mode, resolvedMode, setMode] = useMode();
  const [accent, setAccent] = useAccent();
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ name: string; tab: DetailTab; confirmUnstar: boolean } | null>(null);
  const [saved, setSaved] = useState<SavedView[]>([]);
  const [configured, setConfigured] = useState(true);
  const [importing, setImporting] = useState<ImportProgress | { error: string } | null>(null);
  const [help, setHelp] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [staleExt, setStaleExt] = useState(false);
  const [prefs, setPrefs] = usePrefs();
  const extUpdate = useLive(async () => (await db.kv.get('extUpdate'))?.v as ExtUpdate | null | undefined, null as ExtUpdate | null | undefined);
  const [dismissed, setDismissed] = useState(() => ({
    ext: localStorage.getItem('gsn-dismiss-update') ?? '',
    stale: localStorage.getItem('gsn-dismiss-stale') ?? '',
  }));
  const searchRef = useRef<HTMLInputElement | null>(null);

  const setFilter = (patch: Partial<Filter>) => {
    setFilterState((f) => ({ ...f, ...patch }));
    setLimit(PAGE);
  };

  useEffect(() => {
    void getSettings().then((s) => setConfigured(!!s));
    // 管理页每次从磁盘读取最新文件，但后台和 GitHub 页面上的脚本只在插件（重新）加载时更新
    void send<string>({ type: 'VERSION' })
      .then((v) => setStaleExt(v !== __BUILD_ID__))
      .catch(() => setStaleExt(true));
    // 打开管理页时顺便检查一次新版本（后台也会每 12 小时检查）
    void send({ type: 'CHECK_UPDATE' }).catch(() => {});
    void browser.storage.local.get('savedViews').then((o) => setSaved((o.savedViews as SavedView[]) ?? []));
    // 把当前配色同步到扩展存储，让 GitHub 页面上的组件也用同一套
    void browser.storage.local.set({ accent });
    const onHash = () => {
      const q = new URLSearchParams(location.hash.slice(1)).get('q');
      if (q !== null) setFilter({ q });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const allRows = useMemo(
    () => (kind === 'forks' ? buildForkRows(forks.scan?.items ?? [], records, lives) : buildRows(records, lives)),
    [kind, forks.scan, records, lives],
  );
  const fc = useMemo(() => facets(allRows, filter.status, kind), [allRows, filter.status, kind]);
  const list = useMemo(() => {
    // Fork 模式不按 Star 状态筛选（fork 对应的记录可能已取消 Star）
    const filtered = applyFilter(allRows, kind === 'forks' ? { ...filter, status: 'all' } : filter);
    return theme.arrange ? theme.arrange(filtered) : filtered;
  }, [allRows, filter, theme, kind]);
  const shown = theme.paginate === false ? list : list.slice(0, limit);
  // 编辑器里的可选分类：只用实际存在的分类（不含侧栏为汇总生成的父级），按使用次数排序
  const taxonomy: Taxonomy = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of records) if (r.category) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
    return { categories: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c), tags: fc.tags.map(([t]) => t) };
  }, [records, fc]);
  const detailRow = detail ? allRows.find((r) => rowId(r.rec) === detail.name) : undefined;

  const open = (fullName: string, tab: DetailTab = 'readme') => {
    setSelected(fullName);
    setDetail({ name: fullName, tab, confirmUnstar: false });
  };
  const closeDetail = () => setDetail(null);

  const syncNow = async () => {
    setSyncMsg('同步中…');
    try {
      const r = await send<SyncResult>({ type: 'SYNC_NOW' });
      setSyncMsg(r.skipped ?? r.error ?? `已推送 ${r.pushed} · 拉取 ${r.pulled}`);
    } catch (e) {
      setSyncMsg(errMsg(e));
    }
    setTimeout(() => setSyncMsg(''), 5000);
  };

  const runImport = async () => {
    setImporting({ page: 0, scanned: 0, added: 0, updated: 0, unstarred: 0, done: false });
    try {
      await importStars((p) => setImporting(p));
      void send({ type: 'SYNC_NOW' });
      void send({ type: 'REFRESH_LIVE' });
    } catch (e) {
      const m = errMsg(e);
      setImporting({
        error: /403|Resource not accessible/i.test(m)
          ? '令牌没有读取 Star 列表的权限。请在 GitHub 令牌设置里，把 Account permissions → Starring 设为 Read and write（或至少 Read-only），然后重试。'
          : m,
      });
    }
  };

  const exportAs = (kind: 'md' | 'json') => {
    const now = new Date().toISOString();
    const day = now.slice(0, 10);
    if (kind === 'md') download(`github-stars-${day}.md`, buildReadme(records, now), 'text/markdown');
    else download(`github-stars-${day}.json`, buildExportJson(records, now), 'application/json');
  };

  const saveViews = (v: SavedView[]) => {
    setSaved(v);
    void browser.storage.local.set({ savedViews: v });
  };

  const chooseLayout = (id: string) => {
    localStorage.setItem('gsn-layout', id);
    setLayoutId(id);
    setDetail(null);
  };

  const syncText =
    syncMsg ||
    (!configured
      ? '未配置笔记仓库，仅存本机'
      : syncInfo.error
        ? '⚠ 同步出错'
        : pending
          ? `待同步 ${pending}`
          : `✓ 已同步${syncInfo.at ? ` · ${new Date(syncInfo.at).toLocaleTimeString()}` : ''}`);

  const setKind = (k: 'stars' | 'forks') => {
    if (k === kind) return;
    setKindState(k);
    // 两种模式的视图不同：切换时回到「全部」
    setFilterState((f) => ({ ...f, view: 'all' }));
    setLimit(PAGE);
    setDetail(null);
    setSelected(null);
    history.replaceState(null, '', k === 'forks' ? '#forks' : location.pathname);
  };

  const ctx: DashboardCtx = {
    kind,
    setKind,
    viewMeta: kind === 'forks' ? FORK_VIEW_META : VIEW_META,
    forks: {
      configured: !!forks.auth,
      scope: forks.auth?.scope ?? 'public',
      canWrite: !!forks.auth?.write,
      token: forks.auth?.token ?? '',
      scannedAt: forks.scan?.scannedAt ?? null,
      progress: forks.progress,
      error: forks.error,
      rescan: forks.rescan,
    },
    rows: shown,
    total: list.length,
    hasMore: list.length > shown.length,
    loadMore: () => setLimit((l) => l + PAGE),
    allRows,
    facets: fc,
    taxonomy,
    filter,
    setFilter,
    clearFilter: () => setFilterState({ ...DEFAULT_FILTER, sort: filter.sort, status: filter.status }),
    selected,
    select: setSelected,
    open,
    detail: detail && detailRow ? { row: detailRow, tab: detail.tab, confirmUnstar: detail.confirmUnstar } : null,
    setDetailTab: (tab) => detail && setDetail({ ...detail, tab }),
    setConfirmUnstar: (v) => detail && setDetail({ ...detail, confirmUnstar: v }),
    closeDetail,
    savedViews: saved,
    saveView: () => {
      const name = prompt('给这个筛选起个名字', describeFilter(filter));
      if (name) saveViews([...saved, { id: String(Date.now()), name, filter }]);
    },
    removeView: (id) => saveViews(saved.filter((x) => x.id !== id)),
    sync: { text: syncText, error: !!syncInfo.error && !syncMsg, configured, run: () => void syncNow() },
    actions: { importStars: () => void runImport(), exportAs, showHelp: () => setHelp(true) },
    appearance: { mode, setMode, accent, setAccent, layout: theme.meta.id, setLayout: chooseLayout, layouts: THEMES.map((t) => t.meta) },
    searchRef,
    prefs,
    setPrefs,
    notice: {
      ext: extUpdate && extUpdate.latest !== dismissed.ext ? extUpdate : null,
      stale: staleExt && dismissed.stale !== __BUILD_ID__,
      dismiss: (kind) => {
        const v = kind === 'ext' ? (extUpdate?.latest ?? '') : __BUILD_ID__;
        localStorage.setItem(kind === 'ext' ? 'gsn-dismiss-update' : 'gsn-dismiss-stale', v);
        setDismissed((d) => ({ ...d, [kind]: v }));
      },
    },
  };

  // ───── 快捷键 ─────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (help) setHelp(false);
        else if (detail?.confirmUnstar) setDetail({ ...detail, confirmUnstar: false });
        else if (detail && theme.detail !== 'inline') setDetail(null);
        else if (document.activeElement === searchRef.current) searchRef.current?.blur();
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey || importing) return;
      const idx = shown.findIndex((r) => rowId(r.rec) === selected);
      const cur = shown[idx];
      const move = (d: number) => {
        const next = shown[Math.max(0, Math.min(shown.length - 1, idx + d))];
        if (!next) return;
        setSelected(rowId(next.rec));
        // 内嵌详情的主题：选中即打开
        if (theme.detail === 'inline') setDetail({ name: rowId(next.rec), tab: detail?.tab ?? 'readme', confirmUnstar: false });
      };
      switch (e.key) {
        case '/':
          e.preventDefault();
          searchRef.current?.focus();
          break;
        case 'j':
        case 'ArrowDown':
          e.preventDefault();
          move(1);
          break;
        case 'k':
        case 'ArrowUp':
          e.preventDefault();
          move(-1);
          break;
        case 'Enter':
        case 'o':
          if (cur) open(rowId(cur.rec));
          break;
        case 'e':
          if (cur) open(rowId(cur.rec), 'note');
          break;
        case 's': {
          const target = detailRow ?? cur;
          if (!target) break;
          if (target.rec.status === 'starred') setDetail({ name: rowId(target.rec), tab: detail?.tab ?? 'readme', confirmUnstar: true });
          else void send({ type: 'SET_STAR', fullName: target.rec.fullName, platform: target.rec.platform, starred: true }).catch((err) => setSyncMsg(errMsg(err)));
          break;
        }
        case 'g':
          if (cur) window.open(repoUrl(cur.rec), '_blank');
          break;
        case 'v': {
          const i = THEMES.findIndex((t) => t.meta.id === theme.meta.id);
          chooseLayout(THEMES[(i + 1) % THEMES.length]!.meta.id);
          break;
        }
        case '?':
          setHelp(true);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const Page = theme.Component;
  return (
    <DashCtx.Provider value={ctx}>
      <div
        class={`gsn-root${prefs.stickyToolbar ? ' sticky-toolbar' : ''}${prefs.stickySidebar ? '' : ' no-sticky-side'}${prefs.showDescription ? '' : ' hide-desc'}`}
        data-theme={resolvedMode}
        data-layout={theme.meta.id}
      >
        <Page />

        {ctx.detail && theme.detail !== 'inline' && <Drawer row={ctx.detail.row} />}

        {importing && (
          <div class="modal-mask">
            <div class="modal">
              <h3>导入历史 Star</h3>
              {'error' in importing ? (
                <>
                  <p class="bad">{importing.error}</p>
                  <div class="actions">
                    <button class="btn" onClick={() => setImporting(null)}>
                      关闭
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p class="muted small">
                    从 GitHub 拉取你的全部 Star，补齐本地没有的项目、识别改过名的仓库。已有的笔记不会被改动。全部完成后合并成一次提交同步到笔记仓库。
                  </p>
                  <div class="progress">
                    <div style={{ width: importing.done ? '100%' : `${Math.min(95, importing.page * 12)}%` }} />
                  </div>
                  <p class="small">
                    已扫描 {importing.scanned} 个 · 新增 {importing.added} · 补全 {importing.updated}
                    {importing.unstarred ? ` · 标记已取消 ${importing.unstarred}` : ''}
                  </p>
                  {importing.done && (
                    <div class="actions">
                      <button
                        class="btn primary"
                        onClick={() => {
                          setImporting(null);
                          setFilter({ view: 'needs_note' });
                        }}
                      >
                        去补写笔记 →
                      </button>
                      <button class="btn" onClick={() => setImporting(null)}>
                        完成
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {help && (
          <div class="modal-mask" onClick={() => setHelp(false)}>
            <div class="modal" onClick={(e) => e.stopPropagation()}>
              <h3>快捷键</h3>
              <div class="keys">
                <kbd>/</kbd>
                <span>搜索</span>
                <span>
                  <kbd>j</kbd> <kbd>k</kbd>
                </span>
                <span>上下选择</span>
                <span>
                  <kbd>o</kbd> / <kbd>Enter</kbd>
                </span>
                <span>打开详情</span>
                <kbd>e</kbd>
                <span>编辑笔记</span>
                <kbd>s</kbd>
                <span>Star / 取消 Star（取消前会确认）</span>
                <kbd>g</kbd>
                <span>在 GitHub 打开</span>
                <kbd>v</kbd>
                <span>切换排版主题</span>
                <kbd>Esc</kbd>
                <span>关闭</span>
                <span>
                  地址栏 <kbd>gs</kbd> <kbd>空格</kbd>
                </span>
                <span>在浏览器地址栏直接搜索收藏</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashCtx.Provider>
  );
}

render(<App />, document.getElementById('app')!);
