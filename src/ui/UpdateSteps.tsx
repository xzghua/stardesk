import { useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { PROJECT } from '@/core/project';

/** Release 里的安装包地址（文件名见 wxt.config.ts 的 zip.artifactTemplate） */
export const zipUrl = (version: string) =>
  `https://github.com/${PROJECT.repo}/releases/download/v${version}/stardesk-${version}-chrome.zip`;

const RAW = `https://raw.githubusercontent.com/${PROJECT.repo}/master/scripts`;

type Way = 'mac' | 'win' | 'src';

/** 安装 / 更新命令：同一条命令，第一次是安装，之后是更新 */
export const UPDATE_COMMANDS: Record<Way, { label: string; cmd: string; hint: string }> = {
  mac: {
    label: 'macOS / Linux',
    cmd: `curl -fsSL ${RAW}/install.sh | sh`,
    hint: '在「终端」里运行，会把最新版解压到 ~/StarDesk',
  },
  win: {
    label: 'Windows',
    cmd: `irm ${RAW}/install.ps1 | iex`,
    hint: '在 PowerShell 里运行，会把最新版解压到 %USERPROFILE%\\StarDesk',
  },
  src: {
    label: '源码',
    cmd: 'git pull && pnpm install && pnpm build',
    hint: '在 StarDesk 源码目录里运行（从源码构建安装的用这个）',
  },
};

const WAY_KEY = 'gsn-update-way';

function defaultWay(): Way {
  const saved = localStorage.getItem(WAY_KEY) as Way | null;
  if (saved && saved in UPDATE_COMMANDS) return saved;
  return /Windows/i.test(navigator.userAgent) ? 'win' : 'mac';
}

/** 打开浏览器的扩展管理页，并直接定位到 StarDesk */
export function openExtensionsPage() {
  const edge = navigator.userAgent.includes('Edg/');
  void browser.tabs.create({ url: `${edge ? 'edge' : 'chrome'}://extensions/?id=${browser.runtime.id}` });
}

/** 重新加载插件（读取磁盘上的新文件）；重新加载后后台会把当前页面重新打开 */
export async function reloadExtension(reopen: 'dashboard' | 'options' = 'dashboard') {
  await browser.storage.local.set({ reopenAfterReload: reopen });
  browser.runtime.reload();
}

/** 更新步骤：复制命令运行 → 点「重新加载插件」 */
export function UpdateSteps({ reopen = 'dashboard' }: { version?: string; reopen?: 'dashboard' | 'options' }) {
  const [way, setWay] = useState<Way>(defaultWay);
  const [copied, setCopied] = useState(false);
  const c = UPDATE_COMMANDS[way];

  const copy = async () => {
    await navigator.clipboard.writeText(c.cmd);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div class="upd">
      <div class="upd-step">
        <span class="upd-num">1</span>
        <div class="upd-body">
          <div class="upd-tabs">
            {(Object.keys(UPDATE_COMMANDS) as Way[]).map((w) => (
              <button
                key={w}
                class={w === way ? 'on' : ''}
                onClick={() => {
                  setWay(w);
                  localStorage.setItem(WAY_KEY, w);
                }}
              >
                {UPDATE_COMMANDS[w].label}
              </button>
            ))}
          </div>
          <div class="upd-cmd">
            <code>{c.cmd}</code>
            <button class={`btn${copied ? ' done' : ''}`} onClick={() => void copy()}>
              {copied ? '✓ 已复制' : '复制'}
            </button>
          </div>
          <div class="muted small">{c.hint}</div>
        </div>
      </div>
      <div class="upd-step">
        <span class="upd-num">2</span>
        <div class="upd-body">
          <button class="btn primary" onClick={() => void reloadExtension(reopen)}>
            ⟳ 重新加载插件
          </button>
          <div class="muted small">
            运行完命令后点这里，插件会读取新文件并自动重新打开本页；再刷新一下已打开的项目页。笔记和设置都在，不会丢。
          </div>
        </div>
      </div>
    </div>
  );
}
