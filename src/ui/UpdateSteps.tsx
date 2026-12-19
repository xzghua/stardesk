import { browser } from 'wxt/browser';
import { PROJECT } from '@/core/project';

/** Release 里的安装包地址（文件名见 wxt.config.ts 的 zip.artifactTemplate） */
export const zipUrl = (version: string) =>
  `https://github.com/${PROJECT.repo}/releases/download/v${version}/stardesk-${version}-chrome.zip`;

/** 打开浏览器的扩展管理页，并直接定位到 StarDesk */
export function openExtensionsPage() {
  const edge = navigator.userAgent.includes('Edg/');
  void browser.tabs.create({ url: `${edge ? 'edge' : 'chrome'}://extensions/?id=${browser.runtime.id}` });
}

/** 更新步骤：下载安装包 → 解压覆盖 → 重新加载（已解压加载的插件不能自动更新） */
export function UpdateSteps({ version }: { version: string }) {
  return (
    <>
      <ol class="notice-steps">
        <li>
          <a href={zipUrl(version)} target="_blank" rel="noopener noreferrer">
            下载 stardesk-{version}-chrome.zip
          </a>
        </li>
        <li>解压，覆盖原来的插件文件夹（就是当初「加载已解压的扩展程序」选的那个）</li>
        <li>
          <a href="#" onClick={(e) => (e.preventDefault(), openExtensionsPage())}>
            打开扩展管理页
          </a>
          ，在 StarDesk 上点刷新 ⟳，再刷新已打开的项目页
        </li>
      </ol>
      <p class="muted small">从源码安装的：在项目目录执行 <code>git pull &amp;&amp; pnpm install &amp;&amp; pnpm build</code>，再做第 3 步。笔记和设置都保存在浏览器里，更新不会丢。</p>
    </>
  );
}
