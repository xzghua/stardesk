<div align="center">

<img src="docs/images/logo.svg" width="96" alt="StarDesk" />

# StarDesk

**GitHub Star 管家 —— 记住你为什么 Star 它**

Star 的那一刻顺手写一句「这是什么」，以后再打开这个项目，页面上直接看到自己的笔记。<br/>
支持 **GitHub、Gitee、GitLab（含公司自建）、Gitea / Forgejo / Codeberg**；多级分类、标签、新版本提醒、Fork 管理、8 套整页主题，<br/>数据存在**你自己的笔记仓库**里（建议私有），每个平台存到哪里由你决定。

[![version](https://img.shields.io/badge/version-0.4.0-7c3aed)](https://github.com/xzghua/stardesk/releases)
[![license](https://img.shields.io/badge/license-MIT-2563eb)](LICENSE)
[![Chrome](https://img.shields.io/badge/Chrome%20%2F%20Edge-MV3-0ea5e9)](#-安装)
[![MCP](https://img.shields.io/badge/AI-MCP%20ready-10b981)](mcp/README.md)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-f59e0b)](#-参与贡献)

简体中文 · [English](README.en.md)

<img src="docs/images/workbench-dark.jpg" alt="StarDesk 管理页" />

</div>

---

## 🤔 为什么做这个

GitHub 上随手 Star 了几百个项目，过一阵再看：**这是干嘛的？当时为什么收藏？** 全忘了。

GitHub 自带的 Star 只有一个「收藏」动作，没有地方写一句话。StarDesk 在你 Star 的那一刻弹出一个小框，写下「这是什么、为什么收藏、归到哪一类」，以后在任何地方都能看到它。

## ✨ 功能一览

### 在 GitHub 页面上

<table>
<tr>
<td width="50%"><img src="docs/images/popup.png" alt="Star 时弹出笔记框" /></td>
<td width="50%"><img src="docs/images/repo-card.png" alt="项目页笔记卡片" /></td>
</tr>
<tr>
<td><b>⭐ Star 时弹出笔记框</b><br/>原生 Star 照常完成。描述默认填仓库简介，分类逐层点选（不限层级，如 <code>公司 / 阿里</code>），标签回车添加。关掉也不影响 Star。</td>
<td><b>📌 项目页笔记卡片</b><br/>再次打开项目，About 上方显示你的分类、标签、描述和 Star 时间；有新版本时提示 <code>v3.8.0 → v3.9.1</code>。</td>
</tr>
</table>

<img src="docs/images/stars-page.jpg" alt="stars 列表页增强" />

**📋 Stars 列表页增强**：`github.com/你?tab=stars` 顶部是整个收藏的概览（总数、已记笔记、待补充、新版本、一年未更新、分类分布、常用标签），每个仓库下面显示你的笔记，可以直接补写。

### 我的收藏（管理页）

点击工具栏图标打开，或在地址栏输入 `gs` + 空格 + 关键词直接搜索。

| | |
|---|---|
| 🗂 **多级分类 / 标签 / 语言** | 分类不限层级，侧栏分类树可折叠；多维筛选 + 多种排序 |
| 👀 **智能视图** | 待补充 · AI 待确认 · 有新版本 · 一年未更新 · 已归档 · 改过名，一键切换；常用筛选可以存成「智能分类」 |
| 📖 **README 抽屉** | 点卡片在右侧直接读 README、编辑笔记、取消 / 重新 Star |
| 🔔 **新版本提醒 / 健康度** | 对比 Star 时的版本和最新 release；标出已归档、一年没提交的项目 |
| 🔀 **改名识别** | Star 之后仓库改名或转移，笔记自动跟过去，用旧名字也能搜到 |
| ⇣ **导入历史 Star** | 一键拉取以前的全部 Star（带真实 Star 时间），没写笔记的进入「待补充」 |
| 🌐 **多平台** | Gitee、GitLab（含自建）、Gitea / Forgejo / Codeberg 的项目页同样显示笔记、Star 时弹出填写框、能导入历史 Star；管理页按平台筛选 |
| ⑂ **Fork 管理** | 管理页顶部切到「⑂ Fork」，用同一套主题和配色列出你的 Fork，和上游对比领先 / 落后多少提交，按「有自己的改动 / 落后上游 / 从未修改 / 上游已归档」分组；公开 Fork 直接用主令牌，不用额外授权；私有 Fork / 一键同步上游才需要单独授权 |
| ⚙ **设置** | 同步、导入历史 Star、导出 Markdown / JSON、界面偏好（筛选栏吸顶、侧栏跟随等）、AI 整理、检查更新都在设置页 |
| ✨ **新版本提醒** | 插件自己有新版本时，右上角出现小提示，点开有更新说明和步骤 |
| ⌨ **快捷键** | `/` 搜索 · `j` `k` 选择 · `o` 打开 · `e` 编辑 · `s` Star · `v` 换排版 · `?` 帮助 |

### 🎨 8 套整页主题 × 7 套配色 × 明暗

主题决定的是**整个页面怎么排**，不只是换颜色。在右上角「外观」里带缩略图切换：

<table>
<tr>
<td width="50%"><img src="docs/images/tiles-light.jpg" alt="磁贴主题" /><br/><b>🧩 磁贴</b>：项目头像嵌在卡片左上角，头像色晕铺满卡片顶部</td>
<td width="50%"><img src="docs/images/inbox-dark.jpg" alt="收件箱主题" /><br/><b>📥 收件箱</b>：三栏，导航 / 列表 / 常驻详情，逐个整理最顺手</td>
</tr>
<tr>
<td><img src="docs/images/gallery-light.jpg" alt="画廊主题" /><br/><b>🖼 画廊</b>：用仓库预览图做封面的瀑布流</td>
<td><img src="docs/images/workbench-dark.jpg" alt="工作台主题" /><br/><b>🧰 工作台</b>：顶栏 + 侧栏 + 卡片墙 / 表格，功能最全</td>
</tr>
</table>

还有 🔘 **凹角**（卡片一角向内凹陷，圆形头像嵌在凹槽里）、🔦 **聚光灯**（搜索为中心的极简页）、🗂 **看板**（按一级 / 两级分类分列）、🕰 **时光轴**（按 Star 月份回顾）。

配色有星云紫、深海蓝、森林绿、日落橙、玫瑰红、GitHub 蓝、石墨灰，每套都适配浅色 / 深色 / 跟随系统，GitHub 页面上的弹窗和卡片也会跟着换色。

### 🤖 让 AI 帮你整理（可以不给令牌）

通过 [MCP](mcp/README.md)，本机的 AI 编程工具（Claude Code、Codex CLI、Cursor、Gemini CLI、Windsurf、VS Code……）可以读写你的收藏：读 README、补写描述、归类、打标签。

**最省事的方式**：在设置页选择你用的 AI 工具，复制「一键配置」和「一键整理」两段提示词发给它，剩下的它自己完成。也可以手动配置（以 Claude Code 为例）：

```bash
git clone git@github.com:<你>/my-github-stars.git ~/my-github-stars
claude mcp add stardesk -e STARS_DIR=$HOME/my-github-stars -- node <项目路径>/mcp/dist/index.js
```

然后让 AI「整理我的 GitHub 收藏」，或直接问「我 Star 过哪些做限流的 Go 库？」。

- **免令牌**：AI 只读写你本机克隆的文件夹，推送用的是你电脑上已有的 git 登录
- **不覆盖你写的内容**：AI 写的描述标为「🤖 待确认」，你确认后才算数

## 🔒 数据存在哪

```
my-github-stars/            ← 你自己的 GitHub 仓库（建议私有；设为公开就成了可以分享的收藏清单）
├── README.md               ← 自动生成：按分类列出全部项目，在 GitHub 上直接可读
└── repos/
    ├── gofiber__fiber.json ← 每个项目一个文件：描述、分类、标签、Star 时间、当时版本
    └── ...
```

- **每个平台存到哪里由你决定**：比如 GitHub、Gitee 的笔记存到 GitHub 上的笔记仓库，公司 GitLab 的存到公司 GitLab 上的仓库（不出公司网络），Codeberg 的只存本机。其他平台的记录放在 `repos/<平台>/` 子目录，和 GitHub 的互不影响
- 没有任何第三方服务器，插件只和你配置的代码托管平台通信；Gitee / GitLab / Gitea 的网址权限在添加平台时才申请
- 本地优先：先存浏览器，再在后台同步；离线也能用
- 每次同步合并成**一个提交**（导入 1000 个 Star 也只有 1 个 commit），多设备 / AI 的修改按时间自动合并
- 令牌只存在本机，建议只授权这一个仓库
- 纯 JSON，随时可以用脚本处理或迁移到别的工具

## 📦 安装

> 还没上架应用商店，目前从源码安装。需要 Node.js 20+ 和 pnpm。

```bash
git clone https://github.com/xzghua/stardesk.git
cd stardesk
pnpm install
pnpm build          # Edge 用 pnpm build:edge
```

1. 打开 `chrome://extensions`（Edge：`edge://extensions`），开启右上角「开发者模式」
2. 点「加载已解压的扩展程序」，选择 `dist/chrome-mv3`
3. 首次安装会自动打开**设置向导**：创建笔记仓库 → 创建令牌 → 导入历史 Star，大约 2 分钟

> 💡 更新代码重新构建后，要在 `chrome://extensions` 里点插件的刷新按钮 ⟳，并刷新 GitHub 页面（管理页会提醒你）。

<details>
<summary><b>令牌需要哪些权限</b></summary>

创建 [Fine-grained token](https://github.com/settings/personal-access-tokens/new)：

- **Repository access** → Only select repositories → 只选你的笔记仓库
- **Repository permissions → Contents**：Read and write
- **Account permissions → Starring**：Read and write（导入历史 Star、在插件里取消 Star 用，可选）

</details>

## 🛠 开发

```bash
pnpm dev        # 启动带插件的浏览器，修改自动热更新
pnpm test       # 单元测试
pnpm compile    # 类型检查
pnpm zip        # 打包上架用的 zip
```

```
src/
├── core/                 # 与界面无关的逻辑（大部分是纯函数，有单元测试）
│   ├── records.ts        #   记录变更、合并、改名
│   ├── sync.ts           #   同步：增量拉取 + 一次提交推送
│   ├── remote-store.ts   #   笔记仓库读写（插件与 MCP 共用）
│   └── selectors.ts      #   GitHub 页面选择器（GitHub 改版时改这里）
├── entrypoints/
│   ├── background.ts     # 监听 Star 请求、采集元数据、同步
│   ├── github.content/   # 注入 GitHub 页面的弹窗、卡片、stars 列表、Fork 字段
│   ├── dashboard/        # 我的收藏（框架：数据、筛选、快捷键）
│   └── options/          # 设置向导与设置页
├── themes/               # 整页主题，一个主题一个文件夹
└── ui/                   # 共享组件、配色、图标
mcp/                      # MCP 服务（独立 npm 包）
```

## 🤝 参与贡献

最欢迎的贡献是**新的排版主题**：复制 `src/themes/_template`，用现成的积木（顶栏、侧栏、分类树、卡片墙、看板、详情面板……）拼出你喜欢的页面，框架会自动发现，不需要改其他代码。详见 [主题开发指南](src/themes/README.md)。

也欢迎 Issue 和 PR：GitHub 改版导致卡片不显示、新功能建议、翻译等。

## 🗺 路线图

- [x] Star / Fork 时记笔记，项目页显示卡片
- [x] 多级分类、标签、导入历史 Star、新版本提醒、健康度、改名识别
- [x] 8 套整页主题、7 套配色、明暗模式、筛选栏吸顶
- [x] stars 列表页增强、设置向导
- [x] MCP：AI 整理，支持免令牌
- [x] Gitee、GitLab（含自建）、Gitea / Forgejo / Codeberg；每个平台单独选择存储位置
- [x] Fork 管理：和上游对比、分组、同步上游
- [ ] 上架 Chrome / Edge 应用商店，发布 MCP 到 npm
- [ ] Firefox、油猴脚本版本
- [ ] 更多社区主题

## 📄 License

[MIT](LICENSE)
