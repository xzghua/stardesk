/**
 * Fork 管理页：我名下的 fork 和上游的差异，按「有自己的改动 / 落后上游 / 从未修改 / 上游已归档」分组。
 * 数据来自单独授权的 Fork 令牌（设置页 → Fork 管理），扫描结果缓存在本地。
 */
import { liveQuery } from 'dexie';
import { render } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { db, kvGet, kvSet, stripLocal } from '@/core/db';
import { FORK_GROUPS, compareUrl, groupOf, repoSettingsUrl, scanForks, syncForkPageUrl, type ForkGroup, type ForkInfo, type ForkScan } from '@/core/forks';
import { GitHubClient } from '@/core/github-api';
import { send, type Taxonomy } from '@/core/messages';
import type { RepoRecord } from '@/core/model';
import { githubAccount, getConfig } from '@/core/settings';
import { errMsg } from '@/core/sync';
import { fmtDate } from '@/core/format';
import { fmtStars } from '@/themes/shared';
import { useAccent, useMode } from '@/ui/appearance';
import { NoteEditor } from '@/ui/NoteEditor';
import '@/ui/pages.css';
import { widgetCss } from '@/ui/widget-css';
import '../dashboard/dashboard.css';
import './forks.css';

document.head.append(Object.assign(document.createElement('style'), { textContent: widgetCss }));

const SCAN_KEY = 'forkScan';

function App() {
  const [, resolvedMode] = useMode();
  useAccent();
  const [token, setToken] = useState<{ token: string; write: boolean; scope: 'public' | 'all' } | null | undefined>(undefined);
  const [scan, setScan] = useState<ForkScan | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [group, setGroup] = useState<ForkGroup | 'all'>('all');
  const [taxonomy, setTaxonomy] = useState<Taxonomy>({ categories: [], tags: [] });
  const records = useLive(async () => (await db.repos.toArray()).map(stripLocal), [] as RepoRecord[]);

  const [autoRun, setAutoRun] = useState(false);
  useEffect(() => {
    void Promise.all([getConfig(), kvGet<ForkScan>(SCAN_KEY)]).then(([cfg, cached]) => {
      const acc = githubAccount(cfg);
      if (cached) setScan(cached);
      // 有 Fork 令牌：含私有 Fork；否则用主令牌看公开的 Fork
      const t = acc?.forkToken
        ? { token: acc.forkToken, write: !!acc.forkWrite, scope: 'all' as const }
        : acc?.token
          ? { token: acc.token, write: false, scope: 'public' as const }
          : null;
      setToken(t);
      // 没扫描过、范围变了、或缓存超过一天：自动检查一次
      setAutoRun(!!t && (!cached || cached.scope !== t.scope || Date.now() - Date.parse(cached.scannedAt) > 24 * 3600_000));
    });
    void send<Taxonomy>({ type: 'LIST_TAXONOMY' }).then(setTaxonomy, () => {});
  }, []);

  const run = async () => {
    if (!token) return;
    setError('');
    setProgress({ done: 0, total: 0 });
    try {
      const s = await scanForks(token.token, token.scope, (done, total) => setProgress({ done, total }));
      setScan(s);
      await kvSet(SCAN_KEY, s);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setProgress(null);
    }
  };

  useEffect(() => {
    if (autoRun) void run();
  }, [autoRun]);

  /** fork 名 / 上游名 → 记录（笔记） */
  const noteOf = useMemo(() => {
    const byFork = new Map<string, RepoRecord>();
    const byName = new Map<string, RepoRecord>();
    for (const r of records) {
      if ((r.platform ?? 'github') !== 'github') continue;
      if (r.forkFullName) byFork.set(r.forkFullName.toLowerCase(), r);
      byName.set(r.fullName.toLowerCase(), r);
    }
    return (f: ForkInfo) => byFork.get(f.fullName.toLowerCase()) ?? (f.parent ? byName.get(f.parent.fullName.toLowerCase()) : undefined);
  }, [records]);

  const grouped = useMemo(() => {
    const m = new Map<ForkGroup, ForkInfo[]>();
    for (const f of scan?.items ?? []) {
      const g = groupOf(f);
      m.set(g, [...(m.get(g) ?? []), f]);
    }
    return m;
  }, [scan]);

  if (token === undefined) return null;

  return (
    <div class="gsn-root" data-theme={resolvedMode}>
      <div class="app fk-app">
        <header class="topbar glass">
          <div class="brand">
            <span class="logo">⑂</span>我的 Fork
          </div>
          {scan && <span class="muted small">{scan.items.length} 个 · 上次检查 {fmtDate(scan.scannedAt)}</span>}
          <span class="right">
            {token && (
              <button class="btn" disabled={!!progress} onClick={() => void run()}>
                {progress ? `检查中 ${progress.done}/${progress.total || '…'}` : '重新检查'}
              </button>
            )}
            <a class="btn" href="/dashboard.html">
              ← 我的收藏
            </a>
          </span>
        </header>

        {!token ? (
          <section class="glass fk-empty">
            <h3>先配置 GitHub 令牌</h3>
            <p class="muted">Fork 管理用设置页里的 GitHub 令牌读取你公开的 Fork，不需要额外授权。</p>
            <a class="btn primary" href="/options.html">
              去设置 →
            </a>
          </section>
        ) : (
          <>
            {error && <div class="st-msg bad">检查失败：{error}</div>}
            {token.scope === 'public' && (
              <p class="muted small fk-scope">
                显示的是你公开的 Fork（用主令牌读取，不需要额外授权）。要看私有 Fork、或在这里一键同步上游，可以在
                <a href="/options.html#forks"> 设置 → Fork 管理 </a>
                单独授权。
              </p>
            )}
            <div class="fk-tiles">
              <button class={`fk-tile glass${group === 'all' ? ' on' : ''}`} onClick={() => setGroup('all')}>
                <span class="v">{scan?.items.length ?? '–'}</span>
                <span class="muted small">全部 Fork</span>
              </button>
              {FORK_GROUPS.filter((g) => g.id !== 'unknown' || grouped.has('unknown')).map((g) => (
                <button key={g.id} class={`fk-tile glass g-${g.id}${group === g.id ? ' on' : ''}`} onClick={() => setGroup(group === g.id ? 'all' : g.id)}>
                  <span class="v">{grouped.get(g.id)?.length ?? 0}</span>
                  <span class="muted small">{g.title}</span>
                </button>
              ))}
            </div>

            {!scan && progress && <p class="muted">正在检查你的 Fork…</p>}
            {scan && !scan.items.length && <p class="muted">你名下还没有 Fork。</p>}

            {FORK_GROUPS.filter((g) => (group === 'all' || group === g.id) && grouped.get(g.id)?.length).map((g) => (
              <section key={g.id}>
                <div class="fk-group-title">
                  <span class={`fk-dot g-${g.id}`} />
                  {g.title}
                  <span class="muted small">{grouped.get(g.id)!.length} 个 · {g.hint}</span>
                </div>
                <div class="fk-list glass">
                  {grouped.get(g.id)!.map((f) => (
                    <ForkRow key={f.fullName} fork={f} record={noteOf(f)} write={token.write} token={token.token} taxonomy={taxonomy} onSynced={() => void run()} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function ForkRow({
  fork: f,
  record,
  write,
  token,
  taxonomy,
  onSynced,
}: {
  fork: ForkInfo;
  record: RepoRecord | undefined;
  write: boolean;
  token: string;
  taxonomy: Taxonomy;
  onSynced: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const g = groupOf(f);
  const total = Math.max(1, (f.ahead ?? 0) + (f.behind ?? 0));

  const syncUpstream = async () => {
    if (!write) {
      window.open(syncForkPageUrl(f), '_blank');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const r = await new GitHubClient(token).mergeUpstream(f.fullName, f.branch);
      setMsg(r.message || '已同步');
      onSynced();
    } catch (e) {
      const m = errMsg(e);
      setMsg(/409/.test(m) ? '有冲突，不能自动同步：请到 GitHub 上处理' : /403|404/.test(m) ? '令牌没有写权限：请到 GitHub 页面上同步' : m);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="fk-row">
      <div class="fk-who">
        <a class="fk-mine" href={`https://github.com/${f.fullName}`} target="_blank" rel="noopener noreferrer">
          {f.fullName}
          {f.private && <span class="badge muted">私有</span>}
        </a>
        {f.parent ? (
          <span class="fk-up">
            ⑂ 来自{' '}
            <a href={`https://github.com/${f.parent.fullName}`} target="_blank" rel="noopener noreferrer">
              {f.parent.fullName}
            </a>
            <span>★ {fmtStars(f.parent.stars)}</span>
            {f.parent.archived && <span class="badge warn">已归档</span>}
          </span>
        ) : (
          <span class="fk-up">{f.error ? `无法读取：${f.error}` : '上游已删除或不可访问'}</span>
        )}
      </div>

      <div class="fk-ab">
        {f.ahead !== null && f.behind !== null ? (
          <>
            <div class="bar">
              <span class="ahead" style={{ width: `${((f.ahead || 0) / total) * 100}%` }} />
              <span class="behind" style={{ width: `${((f.behind || 0) / total) * 100}%` }} />
            </div>
            <div class="lbl">
              <span>领先 {f.ahead}</span>
              <span>落后 {f.behind}</span>
            </div>
          </>
        ) : (
          <span class="muted small">—</span>
        )}
      </div>

      <div class={`fk-memo${record?.note ? '' : ' empty'}`}>
        {editing && f.parent ? (
          <NoteEditor
            initial={{ note: record?.note ?? '', category: record?.category ?? '', tags: record?.tags ?? [] }}
            suggestedNote={f.parent.description ?? undefined}
            taxonomy={taxonomy}
            autoFocus
            onSave={async (v) => {
              await send({ type: 'SAVE_FORK_NOTE', source: f.parent!.fullName, fork: f.fullName, ...v });
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <span onClick={() => f.parent && setEditing(true)} title="点击编辑">
            {record?.note || '✎ 为什么 fork 它？写一句'}
          </span>
        )}
      </div>

      <div class="fk-acts">
        {f.parent && (f.behind ?? 0) > 0 && (
          <button class="btn" disabled={busy} title={write ? '把上游的更新合并到你的 fork' : '在 GitHub 页面上点「Sync fork」'} onClick={() => void syncUpstream()}>
            {busy ? '同步中…' : write ? '同步上游' : '同步上游 ↗'}
          </button>
        )}
        {f.parent && (
          <a class="btn ghost" href={compareUrl(f)} target="_blank" rel="noopener noreferrer" title="查看上游新增了什么">
            对比
          </a>
        )}
        {g === 'untouched' && (
          <a class="btn ghost" href={repoSettingsUrl(f)} target="_blank" rel="noopener noreferrer" title="仓库设置页最下面可以删除（插件不会直接删除）">
            去删除 ↗
          </a>
        )}
        {msg && <span class="muted small">{msg}</span>}
      </div>
    </div>
  );
}

function useLive<T>(q: () => Promise<T>, init: T): T {
  const [v, setV] = useState(init);
  useEffect(() => {
    const sub = liveQuery(q).subscribe({ next: setV, error: console.error });
    return () => sub.unsubscribe();
  }, []);
  return v;
}

render(<App />, document.getElementById('app')!);
