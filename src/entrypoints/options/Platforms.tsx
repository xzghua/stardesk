/**
 * 设置页：其他平台账号（Gitee / GitLab / Gitea）+ 存储位置 + 「收藏来源 → 存到」映射。
 * GitHub 账号沿用原来的卡片（令牌 + 笔记仓库），这里只管其他平台和映射。
 */
import { liveQuery } from 'dexie';
import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import {
  LOCAL_STORE_ID,
  PLATFORM_DEFAULTS,
  platformId,
  platformsOfStore,
  storeForPlatform,
  type Account,
  type AccountsConfig,
  type RemoteStore,
} from '@/core/accounts';
import { db } from '@/core/db';
import { originPattern } from '@/core/forge-scripts';
import { forkTokenUrl } from '@/core/forks';
import { createForgeClient } from '@/core/forges';
import { GitHubClient } from '@/core/github-api';
import { send } from '@/core/messages';
import { DEFAULT_PLATFORM, platformLabel, type PlatformKind } from '@/core/model';
import { getConfig, saveConfig } from '@/core/settings';
import { errMsg, requeuePlatform } from '@/core/sync';
import { PlatformBadge } from '@/ui/PlatformBadge';
import { Select } from '@/ui/Select';
import { ImportPanel } from './ImportPanel';

type ForgeKind = Exclude<PlatformKind, 'github'>;

/** 配置（storage.local['accounts']），变化时自动刷新 */
export function useConfig(): AccountsConfig | null {
  const [cfg, setCfg] = useState<AccountsConfig | null>(null);
  useEffect(() => {
    const load = () => void getConfig().then(setCfg);
    load();
    const on = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && 'accounts' in changes) load();
    };
    browser.storage.onChanged.addListener(on);
    return () => browser.storage.onChanged.removeListener(on);
  }, []);
  return cfg;
}

function useLive<T>(q: () => Promise<T>, init: T, deps: unknown[] = []): T {
  const [v, setV] = useState(init);
  useEffect(() => {
    const sub = liveQuery(q).subscribe({ next: setV, error: console.error });
    return () => sub.unsubscribe();
  }, deps);
  return v;
}

/** 每个平台的记录数 */
function usePlatformCounts(): Map<string, number> {
  return useLive(async () => {
    const m = new Map<string, number>();
    await db.repos.each((r) => {
      const p = r.platform ?? DEFAULT_PLATFORM;
      m.set(p, (m.get(p) ?? 0) + 1);
    });
    return m;
  }, new Map<string, number>());
}

const KIND_INFO: Record<ForgeKind, { title: string; hint: string; fixedWeb?: boolean; scopes: string; tokenUrl: (web: string) => string; newRepoUrl: (web: string) => string }> = {
  gitee: {
    title: 'Gitee',
    hint: 'gitee.com',
    fixedWeb: true,
    scopes: '勾选 user_info、projects',
    tokenUrl: () => 'https://gitee.com/profile/personal_access_tokens/new',
    newRepoUrl: () => 'https://gitee.com/projects/new',
  },
  gitlab: {
    title: 'GitLab',
    hint: 'gitlab.com 或自建',
    scopes: '勾选 api（只读的话 read_api 也行，但不能 Star / 取消 Star，也不能把笔记存到 GitLab）',
    tokenUrl: (w) => `${w}/-/user_settings/personal_access_tokens?name=StarDesk&scopes=api`,
    newRepoUrl: (w) => `${w}/projects/new#blank_project`,
  },
  gitea: {
    title: 'Gitea / Forgejo',
    hint: 'Codeberg 或自建',
    scopes: '权限选 user：读写、repository：读写',
    tokenUrl: (w) => `${w}/user/settings/applications`,
    newRepoUrl: (w) => `${w}/repo/create`,
  },
};

function normalizeWeb(input: string): string {
  let s = input.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = new URL(s);
  return `${u.protocol}//${u.host}`;
}

const hostOf = (web: string) => {
  try {
    return new URL(web).host;
  } catch {
    return web;
  }
};

export function storeText(cfg: AccountsConfig, storeId: string): string {
  return storeLabel(cfg, storeId);
}

function storeLabel(cfg: AccountsConfig, storeId: string): string {
  if (storeId === LOCAL_STORE_ID) return '💻 只存本机';
  const s = cfg.stores.find((x) => x.id === storeId);
  if (!s) return '💻 只存本机';
  const acc = cfg.accounts.find((a) => a.id === s.accountId);
  return `${acc ? platformLabel(acc.id) : s.kind} · ${s.repo}`;
}

// ───────────────────────── 其他平台账号 ─────────────────────────

export function ForgeAccounts({ cfg }: { cfg: AccountsConfig }) {
  const [adding, setAdding] = useState<ForgeKind | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  const others = cfg.accounts.filter((a) => a.kind !== 'github');

  const remove = async (acc: Account) => {
    const next: AccountsConfig = {
      ...cfg,
      accounts: cfg.accounts.filter((a) => a.id !== acc.id),
      // 只有这个账号能读写的存储位置一起移除（没人映射的话）
      stores: cfg.stores.filter((s) => s.accountId !== acc.id || platformsOfStore(cfg, s.id).some((p) => p !== acc.id)),
    };
    await saveConfig(next);
  };

  return (
    <>
      {others.map((a) => (
        <div class="pf-row" key={a.id}>
          <PlatformBadge platform={a.id} size={30} />
          <span class="pf-meta">
            <b>
              {a.label}
              {a.login ? ` · @${a.login}` : ''}
            </b>
            <span class="muted small">
              {hostOf(a.web)} · 笔记存到 → {storeLabel(cfg, a.storeId)}
            </span>
            {importing === a.id && (
              <div style="margin-top:8px">
                <ImportPanel platform={a.id} compact />
              </div>
            )}
          </span>
          <span class="row">
            {importing !== a.id && (
              <button class="btn" onClick={() => setImporting(a.id)}>
                导入 Star
              </button>
            )}
            <a class="btn ghost" href={a.web} target="_blank" rel="noopener noreferrer">
              打开 ↗
            </a>
            <button class="btn ghost" title="移除这个平台：本机已有的笔记保留" onClick={() => void remove(a)}>
              移除
            </button>
          </span>
        </div>
      ))}
      <div class="pf-add">
        {(Object.keys(KIND_INFO) as ForgeKind[]).map((k) => (
          <button class="pf-opt" key={k} onClick={() => setAdding(k)}>
            <PlatformBadge platform={k === 'gitea' ? 'gitea@codeberg.org' : k} size={28} />
            <span>
              <b>＋ {KIND_INFO[k].title}</b>
              <br />
              <span class="muted small">{KIND_INFO[k].hint}</span>
            </span>
          </button>
        ))}
      </div>
      {adding && <AddPlatformDialog kind={adding} cfg={cfg} onClose={() => setAdding(null)} />}
    </>
  );
}

interface Check {
  ok: boolean | null;
  text: string;
}

function AddPlatformDialog({ kind, cfg, onClose }: { kind: ForgeKind; cfg: AccountsConfig; onClose: () => void }) {
  const info = KIND_INFO[kind];
  const [web, setWeb] = useState(PLATFORM_DEFAULTS[kind].web);
  const [token, setToken] = useState('');
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [login, setLogin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const githubStore = cfg.stores.find((s) => s.id === cfg.accounts.find((a) => a.id === DEFAULT_PLATFORM)?.storeId);
  const [choice, setChoice] = useState<string>(githubStore ? `store:${githubStore.id}` : 'new');
  const [newRepo, setNewRepo] = useState('');

  let normWeb = '';
  try {
    normWeb = normalizeWeb(web);
  } catch {
    /* 地址不合法 */
  }
  const selfHosted = normWeb && normWeb !== PLATFORM_DEFAULTS[kind].web;

  const check = async () => {
    setError('');
    setChecks(null);
    if (!normWeb) return setError('地址格式不对');
    const pattern = originPattern(normWeb);
    if (!pattern) return setError('地址格式不对');
    // 必须在点击事件里第一时间申请权限（浏览器要求用户手势）
    const granted = await browser.permissions.request({ origins: [pattern] }).catch(() => false);
    setBusy(true);
    const out: Check[] = [];
    try {
      if (!granted) {
        out.push({ ok: false, text: `没有授权访问 ${hostOf(normWeb)}：插件需要这个权限才能在页面上显示笔记、调用接口` });
        return;
      }
      out.push({ ok: true, text: `已授权访问 ${hostOf(normWeb)}` });
      const client = createForgeClient({ kind, api: PLATFORM_DEFAULTS[kind].api(normWeb), token: token.trim() });
      if (!client) return;
      let user: { login: string };
      try {
        user = await client.getUser();
      } catch (e) {
        out.push({ ok: false, text: `令牌无效或地址不对：${errMsg(e)}` });
        return;
      }
      setLogin(user.login);
      if (!newRepo) setNewRepo(`${user.login}/my-stars`);
      out.push({ ok: true, text: `令牌有效 · @${user.login}` });
      try {
        const page = await client.listStarred(1);
        out.push({ ok: true, text: `可以读取 Star 列表（${page.items.length}${page.hasNext ? '+' : ''} 个）` });
      } catch (e) {
        out.push({ ok: false, text: `读取 Star 列表失败：${errMsg(e)}` });
      }
    } finally {
      setChecks(out);
      setBusy(false);
    }
  };

  const save = async () => {
    setError('');
    setBusy(true);
    try {
      const id = platformId(kind, normWeb);
      const api = PLATFORM_DEFAULTS[kind].api(normWeb);
      let stores = cfg.stores;
      let storeId = LOCAL_STORE_ID;
      if (choice.startsWith('store:')) storeId = choice.slice(6);
      else if (choice === 'new') {
        const repoPath = newRepo.trim().replace(/^\/+|\/+$/g, '');
        if (!/^[^/\s]+(\/[^/\s]+)+$/.test(repoPath)) throw new Error('仓库路径格式应为 owner/name');
        const client = createForgeClient({ kind, api, token: token.trim() })!;
        try {
          await client.getRepo(repoPath);
        } catch {
          throw new Error(`没找到仓库 ${repoPath}：请先在 ${hostOf(normWeb)} 上创建（建议设为私有），再点保存`);
        }
        const existing = stores.find((s) => s.accountId === id && s.repo.toLowerCase() === repoPath.toLowerCase());
        if (existing) storeId = existing.id;
        else {
          storeId = `${kind}-${Date.now().toString(36)}`;
          stores = [...stores, { id: storeId, kind, accountId: id, repo: repoPath, label: repoPath.split('/').pop()! }];
        }
      }
      const acc: Account = {
        id,
        kind,
        label: platformLabel(id),
        web: normWeb,
        api,
        token: token.trim(),
        login: login || undefined,
        storeId,
      };
      await saveConfig({ ...cfg, stores, accounts: [...cfg.accounts.filter((a) => a.id !== id), acc] });
      setSaved(id);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const tokenOk = !!checks?.some((c) => c.text.startsWith('令牌有效'));

  // 渲染到 body：卡片的 backdrop-filter 会让 position: fixed 相对卡片定位
  return createPortal(
    <div class="dlg-mask gsn-root" data-theme={document.querySelector('.gsn-root')?.getAttribute('data-theme') ?? undefined} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="dlg glass-panel">
        <h3>
          <PlatformBadge platform={kind === 'gitea' ? 'gitea@codeberg.org' : kind} size={28} /> 添加 {info.title}
        </h3>

        {saved ? (
          <>
            <p>✓ 已添加。现在可以把这个平台上已有的 Star 导入进来：</p>
            <ImportPanel platform={saved} />
            <p class="muted small" style="margin-top:12px">
              已经打开的 {hostOf(normWeb)} 页面需要刷新一次，才能看到笔记卡片。
            </p>
            <div class="dlg-acts">
              <button
                class="btn primary"
                onClick={() => {
                  void send({ type: 'SYNC_NOW' });
                  onClose();
                }}
              >
                完成
              </button>
            </div>
          </>
        ) : (
          <>
            {!info.fixedWeb && (
              <div class="fld">
                <div class="field-label">地址</div>
                <input class="text" value={web} onInput={(e) => setWeb(e.currentTarget.value)} placeholder={PLATFORM_DEFAULTS[kind].web} />
                <div class="muted small">
                  {kind === 'gitlab' ? 'gitlab.com 直接用默认地址；公司自建的填公司地址。' : 'Codeberg 直接用默认地址；自建的 Gitea / Forgejo 填自己的地址。'}
                  检测时浏览器会请你授权访问这个网址。
                </div>
              </div>
            )}
            <div class="fld">
              <div class="field-label">个人访问令牌</div>
              <input
                class="text"
                style="-webkit-text-security:disc"
                autocomplete="off"
                value={token}
                onInput={(e) => setToken(e.currentTarget.value)}
              />
              <div class="muted small">
                {normWeb && (
                  <a href={info.tokenUrl(normWeb)} target="_blank" rel="noopener noreferrer">
                    去生成令牌 ↗
                  </a>
                )}{' '}
                {info.scopes}。令牌只存在本机。
              </div>
            </div>

            {checks && (
              <ul class="checks">
                {checks.map((c) => (
                  <li key={c.text} class={c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'warn'}>
                    <span class="ck-icon">{c.ok === true ? '✓' : c.ok === false ? '✕' : '!'}</span>
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
            )}

            {tokenOk && (
              <div class="fld">
                <div class="field-label">这个平台的笔记存到</div>
                <div class="radio">
                  {cfg.stores.map((s) => (
                    <label key={s.id} class={choice === `store:${s.id}` ? 'on' : ''}>
                      <input type="radio" checked={choice === `store:${s.id}`} onChange={() => setChoice(`store:${s.id}`)} />
                      <span>
                        <b>{storeLabel(cfg, s.id)}</b>
                        <small>和其他平台的收藏放在一起</small>
                      </span>
                    </label>
                  ))}
                  <label class={choice === 'new' ? 'on' : ''}>
                    <input type="radio" checked={choice === 'new'} onChange={() => setChoice('new')} />
                    <span>
                      <b>这个 {info.title} 上的一个仓库</b>
                      <small>
                        {selfHosted ? '推荐用于公司实例：笔记留在公司网络里。' : ''}
                        {kind === 'gitee' ? 'Gitee 不支持一次提交多个文件，每个文件单独一个提交。' : ''}
                      </small>
                      {choice === 'new' && (
                        <span class="row" style="margin-top:6px">
                          <input class="text" style="max-width:260px" value={newRepo} onInput={(e) => setNewRepo(e.currentTarget.value)} />
                          <a class="small" href={info.newRepoUrl(normWeb)} target="_blank" rel="noopener noreferrer">
                            还没有？去创建（建议私有）↗
                          </a>
                        </span>
                      )}
                    </span>
                  </label>
                  <label class={choice === 'local' ? 'on' : ''}>
                    <input type="radio" checked={choice === 'local'} onChange={() => setChoice('local')} />
                    <span>
                      <b>💻 只存本机</b>
                      <small>不同步；以后可以在「存储位置」里改</small>
                    </span>
                  </label>
                </div>
              </div>
            )}

            {error && <p class="bad small">{error}</p>}
            <div class="dlg-acts">
              <button class="btn ghost" onClick={onClose}>
                取消
              </button>
              {tokenOk ? (
                <button class="btn primary" disabled={busy} onClick={() => void save()}>
                  保存
                </button>
              ) : (
                <button class="btn primary" disabled={busy || !token.trim()} onClick={() => void check()}>
                  {busy ? '检测中…' : '授权并检测'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

// ───────────────────────── 存储位置 + 映射 ─────────────────────────

export function StoresSection({ cfg }: { cfg: AccountsConfig }) {
  const counts = usePlatformCounts();
  const errors = useLive(
    async () => {
      const out: Record<string, string | null> = {};
      for (const s of cfg.stores) out[s.id] = ((await db.kv.get(`syncError:${s.id}`))?.v as string | null) ?? null;
      return out;
    },
    {} as Record<string, string | null>,
    [cfg],
  );
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState('');

  const countOf = (storeId: string) =>
    cfg.accounts.filter((a) => storeForPlatform(cfg, a.id).id === storeId).reduce((n, a) => n + (counts.get(a.id) ?? 0), 0);
  const localCount = [...counts.entries()].filter(([p]) => storeForPlatform(cfg, p).id === LOCAL_STORE_ID).reduce((n, [, c]) => n + c, 0);

  const remap = async (acc: Account, storeId: string) => {
    if (storeId === acc.storeId) return;
    await saveConfig({ ...cfg, accounts: cfg.accounts.map((a) => (a.id === acc.id ? { ...a, storeId } : a)) });
    if (storeId !== LOCAL_STORE_ID) {
      const n = await requeuePlatform(acc.id);
      setMsg(`${platformLabel(acc.id)} 的 ${n} 条笔记会在下次同步时写到新位置（旧位置的文件保留）`);
      void send({ type: 'SYNC_NOW' });
    } else setMsg(`${platformLabel(acc.id)} 以后只存本机`);
  };

  const removeStore = async (s: RemoteStore) => {
    await saveConfig({ ...cfg, stores: cfg.stores.filter((x) => x.id !== s.id) });
  };

  const options = [
    ...cfg.stores.map((s) => ({ value: s.id, label: storeLabel(cfg, s.id), icon: <PlatformBadge platform={s.accountId} size={16} /> })),
    { value: LOCAL_STORE_ID, label: '只存本机', icon: <PlatformBadge platform="local" size={16} /> },
  ];

  return (
    <section class="st-card glass-panel">
      <h3>🗄 存储位置</h3>
      <p class="muted small" style="margin:0 0 10px">
        笔记可以存在任意平台的仓库里，也可以只存本机。每个平台单独选择存到哪里。
      </p>
      <div class="store-list">
        {cfg.stores.map((s) => {
          const used = platformsOfStore(cfg, s.id);
          const err = errors[s.id];
          return (
            <div class="pf-row" key={s.id}>
              <PlatformBadge platform={s.accountId} size={30} />
              <span class="pf-meta">
                <b>{s.label}</b>
                <span class="muted small">
                  {platformLabel(s.accountId)} · {s.repo}
                  {s.kind === 'gitee' ? ' · 每个文件单独提交' : ' · 一次同步 = 1 个提交'}
                </span>
                {err && <span class="bad small">同步出错：{err}（修改已暂存本机）</span>}
              </span>
              <span class="row">
                <span class="muted small">{used.length ? `${countOf(s.id)} 条` : '没有平台用它'}</span>
                {!used.length && (
                  <button class="btn ghost" onClick={() => void removeStore(s)}>
                    移除
                  </button>
                )}
              </span>
            </div>
          );
        })}
        <div class="pf-row">
          <PlatformBadge platform="local" size={30} />
          <span class="pf-meta">
            <b>只存本机</b>
            <span class="muted small">不同步，换电脑需要手动导出 / 导入</span>
          </span>
          <span class="muted small">{localCount} 条</span>
        </div>
      </div>
      {adding ? (
        <AddStoreForm cfg={cfg} onDone={() => setAdding(false)} />
      ) : (
        <button class="btn ghost" style="margin-top:8px" disabled={!cfg.accounts.length} onClick={() => setAdding(true)}>
          ＋ 添加存储位置（已添加平台上的任意仓库）
        </button>
      )}

      {cfg.accounts.length > 0 && (
        <div class="map">
          <div class="map-title">收藏来源 → 存到</div>
          {cfg.accounts.map((a) => (
            <div class="map-row" key={a.id}>
              <span>
                <PlatformBadge platform={a.id} size={18} /> {a.label}
                <span class="muted small">{counts.get(a.id) ?? 0} 条</span>
              </span>
              <span class="arrow">→</span>
              <Select value={storeForPlatform(cfg, a.id).id} options={options} onChange={(v) => void remap(a, v)} width={300} />
            </div>
          ))}
        </div>
      )}
      {msg && <p class="ok small" style="margin:10px 0 0">{msg}</p>}
    </section>
  );
}

function AddStoreForm({ cfg, onDone }: { cfg: AccountsConfig; onDone: () => void }) {
  const usable = cfg.accounts.filter((a) => a.token);
  const [accountId, setAccountId] = useState(usable[0]?.id ?? '');
  const [repo, setRepo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const acc = usable.find((a) => a.id === accountId);

  const add = async () => {
    if (!acc) return;
    setError('');
    setBusy(true);
    try {
      const path = repo.trim().replace(/^\/+|\/+$/g, '');
      if (!/^[^/\s]+(\/[^/\s]+)+$/.test(path)) throw new Error('仓库路径格式应为 owner/name');
      let isPrivate = true;
      if (acc.kind === 'github') {
        const r = await new GitHubClient(acc.token).getRepo(path);
        if (r.permissions && !r.permissions.push) throw new Error('令牌对这个仓库没有写权限');
        isPrivate = r.private;
      } else {
        const r = await createForgeClient(acc)!.getRepo(path);
        isPrivate = r.private;
      }
      const id = `${acc.kind}-${Date.now().toString(36)}`;
      await saveConfig({ ...cfg, stores: [...cfg.stores, { id, kind: acc.kind, accountId: acc.id, repo: path, label: path.split('/').pop()! }] });
      if (!isPrivate) setError('已添加。注意：这个仓库是公开的，笔记所有人可见。');
      else onDone();
    } catch (e) {
      setError(/404/.test(errMsg(e)) ? '没找到这个仓库，或令牌没有权限访问' : errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="st-edit">
      <div class="row">
        <Select
          value={accountId}
          options={usable.map((a) => ({ value: a.id, label: a.label, icon: <PlatformBadge platform={a.id} size={16} /> }))}
          onChange={setAccountId}
          width={200}
        />
        <input class="text" style="max-width:260px" placeholder="owner/name" value={repo} onInput={(e) => setRepo(e.currentTarget.value)} />
        <button class="btn primary" disabled={busy || !acc} onClick={() => void add()}>
          检测并添加
        </button>
        <button class="btn ghost" onClick={onDone}>
          取消
        </button>
      </div>
      {error && <p class={`small ${error.startsWith('已添加') ? 'warn' : 'bad'}`}>{error}</p>}
    </div>
  );
}

// ───────────────────────── Fork 管理（可选） ─────────────────────────

export function ForkSection({ cfg }: { cfg: AccountsConfig }) {
  const gh = cfg.accounts.find((a) => a.id === DEFAULT_PLATFORM);
  const [write, setWrite] = useState(!!gh?.forkWrite);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const t = token.trim() || gh?.forkToken || '';
      if (!t) throw new Error('请先填写令牌');
      const client = new GitHubClient(t);
      const user = await client.getUser();
      const page = await client.listMyRepos(1);
      const forks = page.items.filter((r) => r.fork).length;
      const base: Account = gh ?? {
        id: DEFAULT_PLATFORM,
        kind: 'github',
        label: 'GitHub',
        web: 'https://github.com',
        api: 'https://api.github.com',
        token: '',
        storeId: LOCAL_STORE_ID,
      };
      const next: Account = { ...base, login: base.login ?? user.login, forkToken: t, forkWrite: write };
      await saveConfig({ ...cfg, accounts: [next, ...cfg.accounts.filter((a) => a.id !== DEFAULT_PLATFORM)] });
      setToken('');
      setMsg({ ok: true, text: `已保存 · @${user.login}，能读到 ${page.items.length}${page.hasNext ? '+' : ''} 个仓库（第一页里有 ${forks} 个 Fork）。如果数量明显偏少，令牌的 Repository access 要选 All repositories。` });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!gh) return;
    const { forkToken: _t, forkWrite: _w, ...rest } = gh;
    await saveConfig({ ...cfg, accounts: cfg.accounts.map((a) => (a.id === DEFAULT_PLATFORM ? rest : a)) });
    setMsg({ ok: true, text: '已移除 Fork 令牌' });
  };

  return (
    <section class="st-card glass-panel" id="forks">
      <h3>⑂ Fork 管理 · 私有 Fork 与一键同步（可选）</h3>
      <p class="muted small" style="margin:0 0 10px">
        公开的 Fork 直接用上面的 GitHub 令牌就能看，不需要这里。只有想看<b>私有 Fork</b>、或在插件里<b>一键同步上游</b>时才需要单独授权：
        GitHub 令牌的仓库权限对选中的仓库一视同仁，把主令牌放大到「全部仓库」就等于让它能改你所有仓库，所以分开。
      </p>
      <div class="radio">
        <label class={write ? '' : 'on'}>
          <input type="radio" checked={!write} onChange={() => setWrite(false)} />
          <span>
            <b>只读（推荐）</b>
            <small>Repository access 选 All repositories；Contents：Read-only。可以看 Fork 状态，「同步上游」会跳转到 GitHub 页面上操作</small>
          </span>
        </label>
        <label class={write ? 'on' : ''}>
          <input type="radio" checked={write} onChange={() => setWrite(true)} />
          <span>
            <b>读写</b>
            <small>Contents：Read and write。可以在插件里一键「同步上游」</small>
          </span>
        </label>
      </div>
      <div class="fld">
        <div class="field-label">
          Fork 令牌{gh?.forkToken ? `（已保存 …${gh.forkToken.slice(-4)}，留空则沿用）` : ''}
        </div>
        <input class="text" style="-webkit-text-security:disc" autocomplete="off" value={token} onInput={(e) => setToken(e.currentTarget.value)} />
        <div class="muted small">
          <a href={forkTokenUrl(write)} target="_blank" rel="noopener noreferrer">
            去生成令牌 ↗
          </a>{' '}
          令牌只存在本机。
        </div>
      </div>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" disabled={busy} onClick={() => void save()}>
          {busy ? '检测中…' : '检测并保存'}
        </button>
        {gh?.forkToken && (
          <>
            <a class="btn" href="/dashboard.html#forks">
              打开我的 Fork →
            </a>
            <button class="btn ghost" onClick={() => void remove()}>
              移除令牌
            </button>
          </>
        )}
      </div>
      {msg && <p class={`small ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</p>}
    </section>
  );
}
