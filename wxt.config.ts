import { defineConfig } from 'wxt';

// 构建号：整次构建只生成一次。WXT 会把后台、页面、页面脚本分成几批分别打包，
// 如果在 vite 配置函数里取时间，每批都会拿到不同的值，管理页就会一直误报「需要重新加载」。
const BUILD_ID = String(Date.now());

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  // 默认的 .output 是隐藏目录，在 macOS 的「加载已解压的扩展程序」对话框里看不到
  outDir: 'dist',
  // 发布包：dist/stardesk-<版本>-chrome.zip（README 里的下载链接用 GitHub Release 的这个文件名）
  zip: { artifactTemplate: 'stardesk-{{version}}-{{browser}}.zip' },
  manifest: {
    name: 'StarDesk · GitHub Star 管家',
    short_name: 'StarDesk',
    // 固定插件 ID：以后无论文件夹放在哪里、叫什么名字，ID 都不变，浏览器里的本地数据不会丢
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAomgBYQDgp+Su43aI5seea1KMepFezO09RunD54kzQBs11KWHmKbb8qMW24QVLDPh10f/CP8nHQlwcsJI9/VCmBS+Rms9/Cm7qyy3n6otSuMtqkbu50R1HnFuu8OgexJ7vZbkZTgfCIE6lSZsNZCX3SgeuxYXx6InM4PSPA57/9KcHCtelcajtTT4kJTlFQHsyZrgZB9msFWfKf1L/4RDcxvGtBjDsOcT7wwlcpjqekqAhki6ddmWlTze8gu1EcBWeMt37ABqCDYHKBkrYUZLbV6RfahP4UGHddEbUlbZVf2HdrpvOLWCl/EFNxp9i42TgXRNQBgYRcMAC8bfN4JmTQIDAQAB',
    description:
      'Star 时记下「为什么收藏」，再次打开项目直接看到自己的笔记；多级分类、标签、新版本提醒，支持 GitHub、Gitee、GitLab、Gitea，数据存在你自己的笔记仓库。',
    permissions: ['storage', 'unlimitedStorage', 'webRequest', 'alarms', 'scripting'],
    host_permissions: [
      'https://github.com/*',
      'https://api.github.com/*',
      'https://codeload.github.com/*',
    ],
    // Gitee / GitLab / Gitea（含自建实例）：用户在设置页添加平台时，只申请那一个网址的权限
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    action: { default_title: '打开 StarDesk' },
    omnibox: { keyword: 'gs' },
  },
  vite: () => ({
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
    // 每次构建一个新 ID：管理页（每次从磁盘读取）可以据此发现后台 / 页面脚本还是旧版本
    define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  }),
});
