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
import { getSettings, saveSettings } from '@/core/settings';
import { errMsg, importFromRemote, type SyncResult } from '@/core/sync';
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
import './options.css';

document.head.append(Object.assign(document.createElement('style'), { textContent: widgetCss }));

const SETUP_DONE = 'setupDone';

function App() {
  const [, resolvedMode] = useMode();
  const [settings, setSettings] = useState<Settings | null | undefined>(undefined);
  const [wizard, setWizard] = useState(false);

  useEffect(() => {
    void Promise.all([getSettings(), browser.storage.local.get(SETUP_DONE)]).then(([s, o]) => {
      setSettings(s);
      setWizard(!s || location.hash === '#setup' || (!o[SETUP_DONE] && !s));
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

const STEPS = ['欢迎', '创建私密仓库', '创建令牌', '导入历史 Star', '完成'];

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
              <li>🔒 笔记存在<b>你自己的 GitHub 私密仓库</b>里，没有任何第三方服务器</li>
              <li>🤖 可选：让本机的 AI（Claude Code 等）帮你批量整理</li>
            </ul>
            <p class="muted">接下来 3 步，大约 2 分钟：创建私密仓库 → 创建令牌 → 导入以前的 Star。</p>
            <div class="wz-actions">
              <button class="btn primary" onClick={() => setStep(1)}>
                开始设置 →
              </button>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h2>创建一个私密仓库，用来存笔记</h2>
            <p class="muted">每个项目的笔记是一个 JSON 文件，插件还会自动生成一份按分类整理的 README，在 GitHub 上直接可读。</p>
            <div class="field-label">仓库名</div>
            <input class="text" value={repo} onInput={(e) => setRepo(e.currentTarget.value)} />
            <div class="muted small" style="margin-top:4px">也可以填 owner/name 使用组织下的仓库。已经有仓库的话直接下一步。</div>
            <div class="wz-actions">
              <a class="btn primary" href={newRepoUrl(repo.split('/').pop() || DEFAULT_STORE_REPO)} target="_blank" rel="noopener noreferrer">
                在 GitHub 上创建（已预填为 Private）↗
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
  const pending = useLive(() => db.outbox.count(), 0);
  const total = useLive(() => db.repos.count(), 0);
  const lastSync = useLive(async () => (await db.kv.get('lastSyncAt'))?.v as string | undefined, undefined as string | undefined);
  const lastError = useLive(async () => (await db.kv.get('lastSyncError'))?.v as string | null | undefined, undefined as string | null | undefined);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState(settings ? `${settings.storeOwner}/${settings.storeRepo}` : DEFAULT_STORE_REPO);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mcpMode, setMcpMode] = useState<'git' | 'gh' | 'token'>('git');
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

  const mcpCmd = {
    git: `git clone git@github.com:${fullRepo}.git ~/${fullRepo.split('/')[1]}\nclaude mcp add stardesk -e STARS_DIR=$HOME/${fullRepo.split('/')[1]} -- node <项目路径>/mcp/dist/index.js`,
    gh: `gh auth login   # 已登录可跳过\nclaude mcp add stardesk -e STARS_REPO=${fullRepo} -- node <项目路径>/mcp/dist/index.js`,
    token: `claude mcp add stardesk -e GITHUB_TOKEN=<令牌> -e STARS_REPO=${fullRepo} -- node <项目路径>/mcp/dist/index.js`,
  }[mcpMode];

  return (
    <div class="st">
      <header class="st-head">
        <div class="wz-brand">
          <span class="logo">★</span>设置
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
        <h3>🔗 账号与私密仓库</h3>
        {settings ? (
          <div class="kv">
            <span>私密仓库</span>
            <a href={`https://github.com/${fullRepo}`} target="_blank" rel="noopener noreferrer">
              {fullRepo} ↗
            </a>
            <span>令牌</span>
            <span class="muted">已保存（…{settings.token.slice(-4)}），只存在本机</span>
          </div>
        ) : (
          <p class="bad">还没有配置，笔记只保存在本机。</p>
        )}
        {checks && <CheckList checks={checks} />}
        {editing && (
          <div class="st-edit">
            <div class="field-label">私密仓库</div>
            <input class="text" value={repo} onInput={(e) => setRepo(e.currentTarget.value)} />
            <div class="field-label">新令牌（留空则沿用当前令牌）</div>
            <input class="text" style="-webkit-text-security:disc" autocomplete="off" value={token} onInput={(e) => setToken(e.currentTarget.value)} />
          </div>
        )}
        <div class="row" style="margin-top:12px">
          {editing ? (
            <>
              <button class="btn primary" disabled={busy} onClick={() => void saveNew()}>
                检测并保存
              </button>
              <button class="btn ghost" onClick={() => setEditing(false)}>
                取消
              </button>
            </>
          ) : (
            <>
              <button class="btn" disabled={busy || !settings} onClick={() => void recheck()}>
                重新检测
              </button>
              <button class="btn" onClick={() => setEditing(true)}>
                更换令牌 / 仓库
              </button>
            </>
          )}
        </div>
      </section>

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
        <p class="muted small">每次修改几秒后自动同步，另外每 5 分钟自动拉取一次（AI 整理的结果也是这样同步回来的）。</p>
        <div class="row">
          <button
            class="btn"
            disabled={busy || !settings}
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
            disabled={busy || !settings}
            title="换电脑或重装后用：从私密仓库重新拉取全部笔记"
            onClick={() =>
              void act(async () => {
                const r = await importFromRemote();
                return r.error ? { kind: 'bad', text: r.error } : { kind: 'ok', text: `已从私密仓库恢复 ${r.pulled} 条` };
              })
            }
          >
            从私密仓库恢复
          </button>
        </div>
      </section>

      <section class="st-card glass-panel">
        <h3>⇣ 导入历史 Star</h3>
        <p class="muted small">补齐 GitHub 上已有但插件里没有的 Star，识别改过名的仓库，标记已在别处取消的 Star。已有笔记不受影响，可以随时再导一次。</p>
        <ImportPanel />
      </section>

      <section class="st-card glass-panel">
        <h3>🤖 AI 整理（MCP）</h3>
        <p class="muted small">
          让本机的 Claude Code、Cursor 等 AI 工具读写你的收藏：读 README、补写描述、归类、打标签。AI 写的描述标为「待确认」，不会覆盖你自己写的内容。
        </p>
        <div class="seg-tabs">
          <button class={mcpMode === 'git' ? 'on' : ''} onClick={() => setMcpMode('git')}>
            本地克隆（推荐，免令牌）
          </button>
          <button class={mcpMode === 'gh' ? 'on' : ''} onClick={() => setMcpMode('gh')}>
            gh 命令行登录
          </button>
          <button class={mcpMode === 'token' ? 'on' : ''} onClick={() => setMcpMode('token')}>
            令牌
          </button>
        </div>
        <p class="muted small">
          {mcpMode === 'git' && 'AI 只读写你本机克隆的那个文件夹，推送用的是你电脑上已有的 git 登录（SSH key 等），不需要给它任何令牌。'}
          {mcpMode === 'gh' && '借用 gh 命令行工具的登录状态，不需要单独配置令牌。'}
          {mcpMode === 'token' && '直接给 MCP 一个令牌（可以和插件用同一个）。'}
        </p>
        <pre class="cmd">{`pnpm -C mcp install && pnpm -C mcp build   # 在插件项目目录执行一次\n${mcpCmd}`}</pre>
        <p class="muted small">
          然后在 Claude Code 里运行 <code>/mcp__stardesk__organize_stars</code>，或直接问「我 Star 过哪些做限流的 Go 库？」。
        </p>
      </section>

      <PrefsSection />
      <ExportSection />
      <ShortcutsSection />
      <AboutSection />

      <p class="muted small st-foot">
        StarDesk v{browser.runtime.getManifest().version} · 构建 {__BUILD_ID__} · 数据只存在本机和你的私密仓库
      </p>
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
      <p class="muted small">对所有排版主题生效，修改后「我的收藏」页面立即更新。排版主题、配色、明暗在「我的收藏」右上角的「外观」里切换。</p>
      <div class="prefs">
        <Toggle k="stickyToolbar" label="搜索与筛选栏吸顶" hint="项目多、往下翻的时候，筛选栏固定在顶部（筛选栏右侧的 📌 也能切换）" />
        <Toggle k="stickySidebar" label="侧栏跟随滚动" hint="分类树等侧栏固定在视口内" />
        <Toggle k="showStats" label="顶栏显示统计" hint="待补充、新版本、一年未更新等数量" />
        <Toggle k="showDescription" label="卡片显示仓库简介" hint="关闭后卡片只显示你自己的笔记，更清爽" />
        <label class="pref">
          <span class="pref-text">
            <b>凹角主题：头像位置</b>
            <span class="muted small">卡片哪个角凹进去放头像</span>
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
      <p class="muted small">私密仓库本身就是一份完整备份；这里可以再导出一份文件。</p>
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
      <p class="muted small">在「我的收藏」页面按 <kbd>?</kbd> 也能随时查看。</p>
    </section>
  );
}

function AboutSection() {
  const current = browser.runtime.getManifest().version;
  const update = useLive(async () => (await db.kv.get('extUpdate'))?.v as ExtUpdate | null | undefined, null as ExtUpdate | null | undefined);
  const checkedAt = useLive(async () => (await db.kv.get('extUpdateCheckedAt'))?.v as string | undefined, undefined as string | undefined);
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
          v{current} <span class="muted small">（构建 {__BUILD_ID__}）</span>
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
          ) : (
            <span class="muted">已是最新{checkedAt ? `（检查于 ${new Date(checkedAt).toLocaleString()}）` : ''}</span>
          )}
        </span>
        <span>项目主页</span>
        <a href={PROJECT.homepage} target="_blank" rel="noopener noreferrer">
          {PROJECT.repo} ↗
        </a>
      </div>
      {update && (
        <ol class="wz-list numbered small">
          <li>
            在项目目录执行 <code>git pull &amp;&amp; pnpm install &amp;&amp; pnpm build</code>（或下载 Release 里的 zip 解压覆盖）
          </li>
          <li>
            打开 <code>chrome://extensions</code>，在 StarDesk 上点刷新 ⟳，再刷新 GitHub 页面
          </li>
        </ol>
      )}
      <button class="btn" disabled={checking} onClick={() => void check()}>
        {checking ? '检查中…' : '检查更新'}
      </button>
    </section>
  );
}

render(<App />, document.getElementById('app')!);
