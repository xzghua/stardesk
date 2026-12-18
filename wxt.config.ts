import { defineConfig } from 'wxt';

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  // 默认的 .output 是隐藏目录，在 macOS 的「加载已解压的扩展程序」对话框里看不到
  outDir: 'dist',
  manifest: {
    name: 'StarDesk · GitHub Star 管家',
    short_name: 'StarDesk',
    description:
      'Star 时记下「为什么收藏」，再次打开项目直接看到自己的笔记；多级分类、标签、新版本提醒，数据存在你自己的 GitHub 私密仓库。',
    permissions: ['storage', 'unlimitedStorage', 'webRequest', 'alarms'],
    host_permissions: [
      'https://github.com/*',
      'https://api.github.com/*',
      'https://codeload.github.com/*',
    ],
    action: { default_title: '打开 StarDesk' },
    omnibox: { keyword: 'gs' },
  },
  vite: () => ({
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
    // 每次构建一个新 ID：管理页（每次从磁盘读取）可以据此发现后台 / 页面脚本还是旧版本
    define: { __BUILD_ID__: JSON.stringify(String(Date.now())) },
  }),
});
