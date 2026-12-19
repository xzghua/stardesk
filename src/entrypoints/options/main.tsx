/**
 * 设置页：
 * - 第一次使用（或 #setup）：分步设置向导
 * - 之后：设置总览（连接状态、同步、导入、AI 整理、关于）
 * 外观（排版主题、配色、明暗）是日常操作，放在「我的收藏」右上角，不在这里。
 */
import { liveQuery } from 'dexie';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { db } from '@/core/db';
import { send } from '@/core/messages';
import { DEFAULT_STORE_REPO, type Settings } from '@/core/model';
import { getConfig, getSettings, saveSettings } from '@/core/settings';
import { errMsg, importFromRemote, pendingCount, type SyncResult } from '@/core/sync';
import { allRecords } from '@/core/db';
import { buildExportJson } from '@/core/export';
import { PROJECT, type ExtUpdate } from '@/core/project';
import { buildReadme } from '@/core/readme';
import { useMode } from '@/ui/appearance';
import { usePrefs, type Prefs } from '@/ui/prefs';
import '@/ui/pages.css';
import { widgetCss } from '@/ui/widget-css';
import { testConnection, newRepoUrl, newTokenUrl, type Check } from './connection';
import { ImportPanel } from './ImportPanel';
import { ForgeAccounts, ForkSection, StoresSection, storeText, useConfig } from './Platforms';
import { PlatformBadge } from '@/ui/PlatformBadge';
import { Select } from '@/ui/Select';
import { UpdateSteps, zipUrl } from '@/ui/UpdateSteps';
import './options.css';

document.head.append(Object.assign(document.createElement('style'), { textContent: widgetCss }));

const SETUP_DONE = 'setupDone';

function App() {
  const [, resolvedMode] = useMode();
  const [settings, setSettings] = useState<Settings | null | undefined>(undefined);
  const [wizard, setWizard] = useState(false);

  useEffect(() => {
    void Promise.all([getSettings(), browser.storage.local.get(SETUP_DONE), getConfig()]).then(([s, o, cfg]) => {
      setSettings(s);
      // 一个平台都没配置过、也没走完过向导时才进向导（只用 Gitee / GitLab 的人不会被反复拉回向导）
      setWizard(location.hash === '#setup' || (!s && !cfg.accounts.length && !o[SETUP_DONE]));
    });
  }, []);

  if (settings === undefined) return null;
  return (
    <div class="gsn-root" data-theme={resolvedMode}>
      {wizard ? (
        <Wizard
          initial={settings}
          onFinish={(s) => {
            setSettings(s);
            setWizard(false);
            void browser.storage.local.set({ [SETUP_DONE]: true });
            history.replaceState(null, '', location.pathname);
          }}
        />
      ) : (
        <SettingsView settings={settings} onRerun={() => setWizard(true)} onChange={setSettings} />
      )}
    </div>
  );
}

// ───────────────────────── 设置向导 ─────────────────────────

const STEPS = ['欢迎', '创建笔记仓库', '创建令牌', '导入历史 Star', '完成'];

function Wizard({ initial, onFinish }: { initial: Settings | null; onFinish: (s: Settings) => void }) {
  const [step, setStep] = useState(0);
  const [repo, setRepo] = useState(initial ? initial.storeRepo : DEFAULT_STORE_REPO);
  const [token, setToken] = useState(initial?.token ?? '');
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [saved, setSaved] = useState<Settings | null>(initial);

  const test = async () => {
    setTesting(true);
    setChecks(null);
    try {
      const r = await testConnection(token, repo);
      setChecks(r.checks);
      if (r.ok) {
        const s = { token: token.trim(), storeOwner: r.owner, storeRepo: r.repo };
        await saveSettings(s);
        setSaved(s);
        void send<SyncResult>({ type: 'SYNC_NOW' });
      }
    } catch (e) {
      setChecks([{ label: '连接', ok: false, detail: errMsg(e) }]);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div class="wz">
      <div class="wz-brand">
        <span class="logo">★</span>StarDesk · 设置向导
      </div>
      <ol class="wz-steps">
        {STEPS.map((s, i) => (
          <li key={s} class={i === step ? 'on' : i < step ? 'done' : ''}>
            <span class="wz-num">{i < step ? '✓' : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>

      <section class="wz-card glass-panel">
        {step === 0 && (
          <>
            <h2>Star 的时候，顺手记一句「这是什么」</h2>
            <ul class="wz-list">
              <li>⭐ 在 GitHub 上点 Star，弹出输入框写描述、分类、标签，原生 Star 照常完成</li>
              <li>📌 以后再打开这个项目，页面上直接显示你当时写的笔记</li>
              <li>🔒 笔记存在<b>你自己的 GitHub 仓库</b>里，没有任何第三方服务器</li>
              <li>🤖 可选：让本机的 AI（Claude Code 等）帮你批量整理</li>
            </ul>
            <p class="muted">接下来 3 步，大约 2 分钟：创建笔记仓库 → 创建令牌 → 导入以前的 Star。</p>
            <div class="wz-actions">
              <button class="btn primary" onClick={() => setStep(1)}>
                开始设置 →
              </button>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h2>创建一个仓库，用来存笔记</h2>
            <p class="muted">
              每个项目的笔记是一个 JSON 文件，插件还会自动生成一份按分类整理的 README。<b>建议设为私有</b>；如果想把收藏清单分享出去，公开也可以。
            </p>
            <div class="field-label">仓库名</div>
            <input class="text" value={repo} onInput={(e) => setRepo(e.currentTarget.value)} />
            <div class="muted small" style="margin-top:4px">也可以填 owner/name 使用组织下的仓库。已经有仓库的话直接下一步。</div>
            <div class="wz-actions">
              <a class="btn primary" href={newRepoUrl(repo.split('/').pop() || DEFAULT_STORE_REPO)} target="_blank" rel="noopener noreferrer">
                在 GitHub 上创建 ↗
              </a>
              <button class="btn" onClick={() => setStep(2)}>
                我已创建，下一步 →
              </button>
              <button class="btn ghost" onClick={() => setStep(0)}>
                上一步
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2>创建一个只能访问这个仓库的令牌</h2>
            <ol class="wz-list numbered">
              <li>
                点下面的按钮打开令牌创建页
              </li>
              <li>
                <b>Repository access</b> 选 <b>Only select repositories</b>，只勾选 <code>{repo}</code>
              </li>
              <li>
                <b>Repository permissions → Contents</b>：Read and write
              </li>
              <li>
                <b>Account permissions → Starring</b>：Read and write（用于导入历史 Star、在插件里取消 Star，可选）
              </li>
              <li>生成后复制令牌，粘贴到下面</li>
            </ol>
            <a class="btn" href={newTokenUrl()} target="_blank" rel="noopener noreferrer">
              打开令牌创建页 ↗
            </a>
            <div class="field-label">令牌</div>
            <input
              class="text"
              type="text"
              style="-webkit-text-security:disc"
              autocomplete="off"
              placeholder="github_pat_..."
              value={token}
              onInput={(e) => setToken(e.currentTarget.value)}
            />
            <p class="muted small">🔒 令牌只保存在本机浏览器里，只发送给 api.github.com。权限只限这一个仓库，即使泄露影响也很小。</p>
            {checks && <CheckList checks={checks} />}
            <div class="wz-actions">
              {saved && checks?.every((c) => c.ok !== false) ? (
                <button class="btn primary" onClick={() => setStep(3)}>
                  连接成功，下一步 →
                </button>
              ) : (
                <button class="btn primary" disabled={!token.trim() || testing} onClick={() => void test()}>
                  {testing ? '检测中…' : '测试连接'}
                </button>
              )}
              <button class="btn ghost" onClick={() => setStep(1)}>
                上一步
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h2>把以前的 Star 都导进来</h2>
            <p class="muted">
              从 GitHub 拉取你的全部 Star（带真实的 Star 时间），没写过笔记的会出现在「待补充」里，之后可以慢慢补，或者交给 AI 整理。已有的笔记不会被改动。
            </p>
            <ImportPanel />
            <div class="wz-actions">
              <button class="btn primary" onClick={() => setStep(4)}>
                下一步 →
              </button>
              <button class="btn ghost" onClick={() => setStep(4)}>
                跳过，以后再导入
              </button>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h2>🎉 设置完成</h2>
            <ul class="wz-list">
              <li>去 GitHub 上 Star 一个项目，试试弹出的笔记框</li>
              <li>点浏览器工具栏上的插件图标打开「我的收藏」；右上角「外观」可以换排版主题和配色</li>
              <li>在地址栏输入 <code>gs</code> + 空格 + 关键词，直接搜索你的收藏</li>
              <li>想让 AI 帮你整理？在设置页的「AI 整理」里有不需要令牌的配置方法</li>
            </ul>
            <div class="wz-actions">
              <a class="btn primary" href="/dashboard.html" onClick={() => saved && onFinish(saved)}>
                打开我的收藏 →
              </a>
              <button class="btn" onClick={() => saved && onFinish(saved)}>
                查看设置
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul class="checks">
      {checks.map((c) => (
        <li key={c.label} class={c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'warn'}>
          <span class="ck-icon">{c.ok === true ? '✓' : c.ok === false ? '✕' : '!'}</span>
          <b>{c.label}</b>
          <span class="muted">{c.detail}</span>
        </li>
      ))}
    </ul>
  );
}

// ───────────────────────── 设置总览 ─────────────────────────

function useLive<T>(q: () => Promise<T>, init: T): T {
  const [v, setV] = useState(init);
  useEffect(() => {
    const sub = liveQuery(q).subscribe({ next: setV, error: console.error });
    return () => sub.unsubscribe();
  }, []);
  return v;
}

function SettingsView({ settings, onRerun, onChange }: { settings: Settings | null; onRerun: () => void; onChange: (s: Settings) => void }) {
  const pending = useLive(() => pendingCount(), 0);
  const cfg = useConfig();
  const anyStore = !!cfg?.stores.length;
  const ghAccount = cfg?.accounts.find((a) => a.id === 'github');
  const total = useLive(() => db.repos.count(), 0);
  const lastSync = useLive(async () => (await db.kv.get('lastSyncAt'))?.v as string | undefined, undefined as string | undefined);
  const lastError = useLive(async () => (await db.kv.get('lastSyncError'))?.v as string | null | undefined, undefined as string | null | undefined);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState(settings ? `${settings.storeOwner}/${settings.storeRepo}` : DEFAULT_STORE_REPO);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fullRepo = settings ? `${settings.storeOwner}/${settings.storeRepo}` : repo;

  const act = async (fn: () => Promise<{ kind: 'ok' | 'bad'; text: string }>) => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg(await fn());
    } catch (e) {
      setMsg({ kind: 'bad', text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const recheck = () =>
    act(async () => {
      if (!settings) return { kind: 'bad', text: '还没有配置' };
      const r = await testConnection(settings.token, fullRepo);
      setChecks(r.checks);
      return r.ok ? { kind: 'ok', text: '连接正常' } : { kind: 'bad', text: '有检查项没通过，见下方' };
    });

  const saveNew = () =>
    act(async () => {
      const t = token.trim() || settings?.token || '';
      const r = await testConnection(t, repo);
      setChecks(r.checks);
      if (!r.ok) return { kind: 'bad', text: '有检查项没通过，没有保存' };
      const s = { token: t, storeOwner: r.owner, storeRepo: r.repo };
      await saveSettings(s);
      onChange(s);
      setEditing(false);
      setToken('');
      await send({ type: 'SYNC_NOW' });
      return { kind: 'ok', text: '已保存并同步' };
    });


  return (
    <div class="st">
      <header class="st-head">
        <div class="wz-brand">
          <a class="logo logo-link" href="/dashboard.html" title="回到我的收藏">
            ★
          </a>
          设置
        </div>
        <span class="spacer" />
        <button class="btn" onClick={onRerun}>
          重新运行设置向导
        </button>
        <a class="btn primary" href="/dashboard.html">
          打开我的收藏 →
        </a>
      </header>
      {msg && <div class={`st-msg ${msg.kind}`}>{msg.text}</div>}

      <section class="st-card glass-panel">
        <h3>🔗 平台账号</h3>
        <div class="pf-row">
          <PlatformBadge platform="github" size={30} />
          <span class="pf-meta">
            <b>GitHub{ghAccount?.login ? ` · @${ghAccount.login}` : ''}</b>
            {settings ? (
              <span class="muted small">
                github.com · 笔记存到 → {cfg ? storeText(cfg, ghAccount?.storeId ?? 'local') : '…'} · 令牌已保存（…{settings.token.slice(-4)}），只存在本机
              </span>
            ) : (
              <span class="muted small">还没有配置令牌和笔记仓库，GitHub 上的笔记只保存在本机</span>
            )}
          </span>
          {!editing && (
            <span class="row">
              <button class="btn" disabled={busy || !settings} onClick={() => void recheck()}>
                重新检测
              </button>
              <button class="btn ghost" onClick={() => setEditing(true)}>
                {settings ? '更换令牌 / 仓库' : '配置'}
              </button>
            </span>
          )}
        </div>
        {checks && <CheckList checks={checks} />}
        {editing && (
          <div class="st-edit">
            <div class="field-label">笔记仓库</div>
            <input class="text" value={repo} onInput={(e) => setRepo(e.currentTarget.value)} />
            <div class="field-label">新令牌（留空则沿用当前令牌）</div>
            <input class="text" style="-webkit-text-security:disc" autocomplete="off" value={token} onInput={(e) => setToken(e.currentTarget.value)} />
            <div class="row" style="margin-top:12px">
              <button class="btn primary" disabled={busy} onClick={() => void saveNew()}>
                检测并保存
              </button>
              <button class="btn ghost" onClick={() => setEditing(false)}>
                取消
              </button>
            </div>
          </div>
        )}
        <div class="section-sub">其他平台</div>
        {cfg && <ForgeAccounts cfg={cfg} />}
      </section>

      {cfg && <StoresSection cfg={cfg} />}
      {cfg && <ForkSection cfg={cfg} />}

      <section class="st-card glass-panel">
        <h3>🔄 同步</h3>
        <div class="kv">
          <span>本地记录</span>
          <span>{total} 个项目</span>
          <span>待推送</span>
          <span>{pending ? `${pending} 条` : '没有'}</span>
          <span>上次同步</span>
          <span class={lastError ? 'bad' : ''}>{lastError ? `出错：${lastError}` : lastSync ? new Date(lastSync).toLocaleString() : '还没有同步过'}</span>
        </div>
        <div class="row">
          <button
            class="btn"
            disabled={busy || !anyStore}
            onClick={() =>
              void act(async () => {
                const r = await send<SyncResult>({ type: 'SYNC_NOW' });
                return r.error ? { kind: 'bad', text: r.error } : { kind: 'ok', text: `同步完成：推送 ${r.pushed}，拉取 ${r.pulled}` };
              })
            }
          >
            立即同步
          </button>
          <button
            class="btn"
            disabled={busy || !anyStore}
            title="换电脑或重装后用：从笔记仓库重新拉取全部笔记"
            onClick={() =>
              void act(async () => {
                const r = await importFromRemote();
                return r.error ? { kind: 'bad', text: r.error } : { kind: 'ok', text: `已从笔记仓库恢复 ${r.pulled} 条` };
              })
            }
          >
            从笔记仓库恢复
          </button>
        </div>
      </section>

      <section class="st-card glass-panel">
        <h3>⇣ 导入 GitHub 上的历史 Star</h3>
        <ImportPanel />
      </section>

      <AiSection fullRepo={fullRepo} />

      <PrefsSection />
      <ExportSection />
      <ShortcutsSection />
      <AboutSection />

    </div>
  );
}

// ───────────────────────── 界面偏好 / 导出 / 快捷键 / 关于 ─────────────────────────

function Toggle({ k, label, hint }: { k: keyof Prefs; label: string; hint?: string }) {
  const [prefs, setPrefs] = usePrefs();
  const on = prefs[k] === true;
  return (
    <label class="pref">
      <span class="pref-text">
        <b>{label}</b>
        {hint && <span class="muted small">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={on} class={`switch${on ? ' on' : ''}`} onClick={() => setPrefs({ [k]: !on } as Partial<Prefs>)}>
        <span />
      </button>
    </label>
  );
}

function PrefsSection() {
  const [prefs, setPrefs] = usePrefs();
  return (
    <section class="st-card glass-panel">
      <h3>🧭 界面偏好</h3>
      <div class="prefs">
        <Toggle k="stickyToolbar" label="搜索与筛选栏吸顶" />
        <Toggle k="stickySidebar" label="侧栏跟随滚动" />
        <Toggle k="showStats" label="顶栏显示统计" />
        <Toggle k="showDescription" label="卡片显示仓库简介" />
        <label class="pref">
          <span class="pref-text">
            <b>凹角主题头像位置</b>
          </span>
          <span class="seg-tabs">
            <button class={prefs.notchSide === 'left' ? 'on' : ''} onClick={() => setPrefs({ notchSide: 'left' })}>
              左上
            </button>
            <button class={prefs.notchSide === 'right' ? 'on' : ''} onClick={() => setPrefs({ notchSide: 'right' })}>
              右上
            </button>
          </span>
        </label>
      </div>
    </section>
  );
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportSection() {
  const exportAs = async (kind: 'md' | 'json') => {
    const records = await allRecords();
    const now = new Date().toISOString();
    const day = now.slice(0, 10);
    if (kind === 'md') download(`stardesk-${day}.md`, buildReadme(records, now), 'text/markdown');
    else download(`stardesk-${day}.json`, buildExportJson(records, now), 'application/json');
  };
  return (
    <section class="st-card glass-panel">
      <h3>⬇ 导出</h3>
      <div class="row">
        <button class="btn" onClick={() => void exportAs('md')}>
          📝 Markdown（按分类整理）
        </button>
        <button class="btn" onClick={() => void exportAs('json')}>
          🗂 JSON（完整备份）
        </button>
      </div>
    </section>
  );
}

const KEYS: [string, string][] = [
  ['/', '搜索'],
  ['j / k', '上下选择'],
  ['o / Enter', '打开详情'],
  ['e', '编辑笔记'],
  ['s', 'Star / 取消 Star（取消前会确认）'],
  ['g', '在 GitHub 打开'],
  ['v', '切换排版主题'],
  ['Esc', '关闭'],
  ['gs + 空格', '在浏览器地址栏直接搜索收藏'],
];

function ShortcutsSection() {
  return (
    <section class="st-card glass-panel">
      <h3>⌨ 快捷键</h3>
      <div class="keys-grid">
        {KEYS.map(([k, d]) => (
          <div key={k} class="key-row">
            <kbd>{k}</kbd>
            <span>{d}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function AboutSection() {
  const current = browser.runtime.getManifest().version;
  const update = useLive(async () => (await db.kv.get('extUpdate'))?.v as ExtUpdate | null | undefined, null as ExtUpdate | null | undefined);
  const checkedAt = useLive(async () => (await db.kv.get('extUpdateCheckedAt'))?.v as string | undefined, undefined as string | undefined);
  const checkError = useLive(async () => (await db.kv.get('extUpdateError'))?.v as string | null | undefined, null as string | null | undefined);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    await send({ type: 'CHECK_UPDATE' }).catch(() => {});
    setChecking(false);
  };
  return (
    <section class="st-card glass-panel">
      <h3>✨ 关于与更新</h3>
      <div class="kv">
        <span>当前版本</span>
        <span>
          v{current}
        </span>
        <span>最新版本</span>
        <span>
          {update ? (
            <>
              <b class="ok">v{update.latest} 可更新</b>{' '}
              <a href={update.url} target="_blank" rel="noopener noreferrer">
                发布说明 ↗
              </a>
            </>
          ) : checkError ? (
            <span class="warn">暂时查不到（{checkError}），稍后再点「检查更新」</span>
          ) : checkedAt ? (
            <span class="muted">已是最新（检查于 {new Date(checkedAt).toLocaleString()}）</span>
          ) : (
            <span class="muted">还没检查过</span>
          )}
        </span>
        <span>项目主页</span>
        <a href={PROJECT.homepage} target="_blank" rel="noopener noreferrer">
          {PROJECT.repo} ↗
        </a>
      </div>
      {update && <UpdateSteps reopen="options" />}
      <div class="row">
        {update && (
          <a class="btn ghost" href={zipUrl(update.latest)} target="_blank" rel="noopener noreferrer" title="不想用命令：下载 zip，解压覆盖原来的插件文件夹，再点「重新加载插件」">
            手动下载 zip
          </a>
        )}
        <button class="btn" disabled={checking} onClick={() => void check()}>
          {checking ? '检查中…' : '检查更新'}
        </button>
      </div>
    </section>
  );
}

// ───────────────────────── AI 整理（MCP） ─────────────────────────

/** 代码 / 提示词块，右上角一键复制 */
function CopyBlock({ text, title }: { text: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div class="copy-block">
      {title && <div class="copy-title">{title}</div>}
      <button class={`btn copy-btn${copied ? ' done' : ''}`} onClick={() => void copy()}>
        {copied ? '已复制 ✓' : '复制'}
      </button>
      <pre class="cmd">{text}</pre>
    </div>
  );
}

type McpMode = 'git' | 'gh' | 'token';
type Agent = 'auto' | 'claude-code' | 'codex' | 'cursor' | 'gemini' | 'windsurf' | 'vscode';

const AGENTS: [Agent, string][] = [
  ['auto', '通用（自动识别）'],
  ['claude-code', 'Claude Code'],
  ['codex', 'Codex CLI'],
  ['cursor', 'Cursor'],
  ['gemini', 'Gemini CLI'],
  ['windsurf', 'Windsurf'],
  ['vscode', 'VS Code'],
];

/** MCP 服务的启动参数（所有工具通用） */
function serverSpec(mode: McpMode, repo: string, srcDir: string) {
  const name = repo.split('/')[1] ?? 'my-github-stars';
  const env: Record<string, string> =
    mode === 'git' ? { STARS_DIR: `$HOME/${name}` } : mode === 'gh' ? { STARS_REPO: repo } : { GITHUB_TOKEN: '<你的令牌>', STARS_REPO: repo };
  return { command: 'node', args: [`${srcDir.replace(/^~(?=\/|$)/, '$HOME')}/mcp/dist/index.js`], env };
}

const json = (o: unknown) => JSON.stringify(o, null, 2);

/** 第 5 步：把 MCP 注册到所选 AI 工具 */
function registerStep(agent: Agent, spec: ReturnType<typeof serverSpec>): string {
  const envFlags = Object.entries(spec.env).map(([k, v]) => `-e ${k}=${v}`).join(' ');
  const block = json({ mcpServers: { stardesk: spec } });
  const abs = '（配置文件里不能用 $HOME，换成实际的绝对路径）';
  switch (agent) {
    case 'claude-code':
      return `5. 注册 MCP（已注册过 stardesk 就先执行 \`claude mcp remove stardesk\`）：
   \`claude mcp add stardesk --scope user ${envFlags} -- ${spec.command} ${spec.args.join(' ')}\`
6. 执行 \`claude mcp list\` 确认 stardesk 状态正常。`;
    case 'codex':
      return `5. 在 ~/.codex/config.toml 中添加（已有 [mcp_servers.stardesk] 就替换）${abs}：
[mcp_servers.stardesk]
command = "${spec.command}"
args = ${JSON.stringify(spec.args)}
env = { ${Object.entries(spec.env).map(([k, v]) => `${k} = "${v}"`).join(', ')} }
6. 执行 \`codex mcp list\` 确认 stardesk 已配置。`;
    case 'cursor':
      return `5. 在 ~/.cursor/mcp.json 的 mcpServers 中加入 stardesk（文件不存在就新建，保留已有的其他服务）${abs}：
${block}
6. 提醒我在 Cursor 设置的 MCP 页面确认 stardesk 已启用。`;
    case 'gemini':
      return `5. 在 ~/.gemini/settings.json 的 mcpServers 中加入 stardesk（保留已有配置）${abs}：
${block}
6. 提醒我重启 Gemini CLI 后用 /mcp 确认 stardesk 已连接。`;
    case 'windsurf':
      return `5. 在 ~/.codeium/windsurf/mcp_config.json 的 mcpServers 中加入 stardesk（保留已有配置）${abs}：
${block}
6. 提醒我在 Windsurf 的 MCP 面板里刷新并确认 stardesk 已连接。`;
    case 'vscode':
      return `5. 在 VS Code 的用户级 mcp.json（macOS：~/Library/Application Support/Code/User/mcp.json；Windows：%APPDATA%\\Code\\User\\mcp.json）的 servers 中加入 stardesk（保留已有配置）${abs}：
${json({ servers: { stardesk: { type: 'stdio', ...spec } } })}
6. 提醒我在 VS Code 里执行「MCP: List Servers」确认 stardesk 已启动。`;
    default:
      return `5. 把下面这个 MCP 服务注册到你（当前正在运行的这个 AI 工具）自己的 MCP 配置里，保留已有配置${abs}。不确定你的配置方式就先告诉我你是哪个工具。常见方式：Claude Code 用 \`claude mcp add\`；Codex CLI 写 ~/.codex/config.toml；Cursor 写 ~/.cursor/mcp.json；Gemini CLI 写 ~/.gemini/settings.json；Windsurf 写 ~/.codeium/windsurf/mcp_config.json；VS Code 写用户级 mcp.json。
${block}
6. 确认 stardesk 能正常启动。`;
  }
}

function setupPrompt(agent: Agent, mode: McpMode, repo: string, srcDir: string): string {
  const name = repo.split('/')[1] ?? 'my-github-stars';
  const notesDir = `$HOME/${name}`;
  const src = srcDir.replace(/^~(?=\/|$)/, '$HOME');
  const store = {
    git: `4. 笔记仓库：如果 ${notesDir} 不存在，执行 \`git clone git@github.com:${repo}.git ${notesDir}\`；已存在就执行 \`git -C ${notesDir} pull\`。`,
    gh: `4. 执行 \`gh auth status\` 确认 gh 已登录；没登录就停下来让我运行 \`gh auth login\`。`,
    token: `4. 下面的 <你的令牌> 需要换成我的 GitHub 令牌：如果我没有在这条消息里给出，先问我要。`,
  }[mode];
  return `帮我配置 StarDesk 的 MCP 服务，全程自动完成，不用逐步问我确认：
1. 检查 node（≥ 20）、pnpm、git 是否可用；缺 pnpm 就执行 \`npm i -g pnpm\`。
2. StarDesk 源码目录是 ${src}；如果不存在，执行 \`git clone https://github.com/xzghua/stardesk.git ${src}\`。
3. 执行 \`pnpm -C ${src}/mcp install && pnpm -C ${src}/mcp build\`，确认生成了 ${src}/mcp/dist/index.js。
${store}
${registerStep(agent, serverSpec(mode, repo, srcDir))}
完成后告诉我：需要重启或重新加载哪个工具才能生效，然后发送「一键整理」提示词。`;
}

const ORGANIZE_PROMPT = `用 stardesk 这个 MCP 服务把我的 GitHub 收藏整理一遍，全自动完成，中途不要停下来问我：
1. 先调用 list_categories，了解现有的分类和标签。
2. 循环调用 search_stars(needs_note=true, limit=20) 取一批还没写笔记的项目，直到没有剩余。
3. 每个项目调用 get_readme(max_chars=8000)，结合仓库简介写：
   - 描述：1–2 句中文，说清「它是什么、什么场景用」，不要营销腔；
   - 分类：优先复用已有分类；没有合适的再新建，用 / 分层，最多两级（如 后端/Go、AI/Agent）；
   - 标签：1–3 个简短标签。
4. 每 10 个调用一次 update_notes 提交，不要设置 overwrite（不要覆盖我自己写的内容）。
5. 全部完成后汇总：整理了多少个、新建了哪些分类、哪些项目因信息不足被跳过。`;

function AiSection({ fullRepo }: { fullRepo: string }) {
  const [mode, setMode] = useState<McpMode>('git');
  const [agent, setAgentState] = useState<Agent>(() => (localStorage.getItem('gsn-agent') as Agent) || 'auto');
  const [srcDir, setSrcDir] = useState(() => localStorage.getItem('gsn-src-dir') || '~/stardesk');
  const setAgent = (a: Agent) => {
    setAgentState(a);
    localStorage.setItem('gsn-agent', a);
  };
  const spec = serverSpec(mode, fullRepo, srcDir);
  return (
    <section class="st-card glass-panel">
      <h3>🤖 AI 整理（MCP）</h3>
      <div class="ai-opts">
        <span class="src-dir">
          AI 工具
          <Select<Agent> value={agent} onChange={setAgent} options={AGENTS.map(([value, label]) => ({ value, label }))} width={200} />
        </span>
        <div class="seg-tabs">
          <button class={mode === 'git' ? 'on' : ''} onClick={() => setMode('git')}>
            本地克隆（免令牌）
          </button>
          <button class={mode === 'gh' ? 'on' : ''} onClick={() => setMode('gh')}>
            gh 登录
          </button>
          <button class={mode === 'token' ? 'on' : ''} onClick={() => setMode('token')}>
            令牌
          </button>
        </div>
        <label class="src-dir">
          StarDesk 源码目录
          <input
            class="text"
            value={srcDir}
            onInput={(e) => {
              setSrcDir(e.currentTarget.value);
              localStorage.setItem('gsn-src-dir', e.currentTarget.value);
            }}
          />
        </label>
      </div>
      <CopyBlock title="① 一键配置（只需一次）" text={setupPrompt(agent, mode, fullRepo, srcDir)} />
      <CopyBlock title="② 一键整理（配置生效后发送，以后新 Star 多了再发一次）" text={ORGANIZE_PROMPT} />
      <details class="manual">
        <summary>手动配置</summary>
        <CopyBlock
          text={`# 1. 构建 MCP 服务\npnpm -C ${srcDir}/mcp install && pnpm -C ${srcDir}/mcp build\n\n# 2. 在你的 AI 工具里添加这个 MCP 服务（路径换成绝对路径）\n${json({ mcpServers: { stardesk: spec } })}`}
        />
      </details>
    </section>
  );
}

render(<App />, document.getElementById('app')!);
