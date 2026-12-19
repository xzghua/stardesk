<div align="center">

<img src="docs/images/logo.svg" width="88" alt="StarDesk" />

# StarDesk

**Star 管家 —— 记住你为什么 Star 它**

Star 的那一刻顺手写一句「这是什么」，以后再打开这个项目，页面上直接看到自己的笔记。<br/>
支持 GitHub、Gitee、GitLab（含公司自建）、Gitea / Forgejo / Codeberg，数据只存在**你自己的仓库**里。

[![license](https://img.shields.io/badge/license-MIT-2563eb)](LICENSE)
[![open source](https://img.shields.io/badge/100%25-开源-16a34a)](#-核心特点)
[![platforms](https://img.shields.io/badge/GitHub%20·%20Gitee%20·%20GitLab%20·%20Gitea-支持-0ea5e9)](#-多平台)
[![download](https://img.shields.io/github/v/release/xzghua/stardesk?label=下载&color=7c3aed)](https://github.com/xzghua/stardesk/releases/latest)
[![Chrome](https://img.shields.io/badge/Chrome%20%2F%20Edge-MV3-0ea5e9)](#-安装)
[![MCP](https://img.shields.io/badge/AI-MCP%20ready-10b981)](mcp/README.md)

简体中文 · [English](README.en.md)

<img src="docs/images/workbench-light.jpg" width="880" alt="StarDesk 管理页" />

</div>

---

## 🤔 为什么做这个

随手 Star 了几百个项目，过一阵再看：**这是干嘛的？当时为什么收藏？** 全忘了。

代码托管平台自带的 Star 只有一个「收藏」动作，没有地方写一句话。StarDesk 在你 Star 的那一刻弹出一个小框，写下「这是什么、为什么收藏、归到哪一类」，以后在项目页、Stars 列表、管理页都能看到。

## ✨ 核心特点

<table>
<tr>
<td width="50%" valign="top">

### 🔓 代码 100% 开源，没有隐藏代码
浏览器插件、MCP 服务的**全部源码**都在这个仓库（MIT）。没有统计、没有埋点、没有 StarDesk 自己的服务器；插件只和你配置的代码托管平台通信（外加读取本仓库的 Releases 检查新版本）。你可以自己从源码构建、审查每一行。

</td>
<td width="50%" valign="top">

### 🔒 数据各自存储，别人拿不到
笔记存在**你自己的仓库**里（建议设为私有），本机浏览器里还有一份。令牌只保存在你的浏览器，不经过任何第三方。每个人的数据互相独立，项目作者也看不到你的任何内容。

</td>
</tr>
<tr>
<td valign="top">

### 🔁 多平台、多设备共读一份数据
GitHub、Gitee 的笔记可以存进同一个仓库，公司 GitLab 的单独存在公司内网；换电脑、多台电脑装上插件，指向同一个笔记仓库就自动同步；AI 整理（MCP）读写的也是同一份。

</td>
<td valign="top">

### 🌐 支持 GitHub、Gitee、GitLab、Gitea
GitHub、Gitee、GitLab（gitlab.com 与公司自建）、Gitea / Forgejo / Codeberg 的项目页都能显示笔记、Star 后弹出填写框、导入历史 Star；管理页按平台筛选。

</td>
</tr>
</table>

### ⭐ 直接增强原生页面

<table>
<tr>
<td width="58%"><img src="docs/images/repo-card.jpg" alt="项目页笔记卡片" /></td>
<td width="42%"><img src="docs/images/popup.jpg" alt="Star 时弹出笔记框" /></td>
</tr>
<tr>
<td valign="top"><b>📌 项目页笔记卡片</b><br/>再次打开 Star 过的项目，About 上方显示你的分类、标签、描述和 Star 时间；有新版本时提示 <code>v3.8.0 → v3.9.1</code>，点「编辑」随时修改。</td>
<td valign="top"><b>⭐ Star 时弹出笔记框</b><br/>原生 Star 照常完成。描述默认填仓库简介，分类逐层点选（不限层级），标签回车添加；关掉也不影响 Star。</td>
</tr>
</table>

<table>
<tr>
<td width="52%"><img src="docs/images/stars-page.jpg" alt="Stars 列表页增强" /></td>
<td width="48%" valign="top">

**📋 Stars 列表页增强**

`github.com/你?tab=stars` 顶部多了整个收藏的概览：

- 总收藏、已记笔记、待补充、有新版本、一年未更新、已归档
- 分类分布、常用标签，点一下就在管理页里筛选
- 搜索框直接搜自己的笔记 / 分类 / 标签
- 「只看本页」快速筛选当前页

每个仓库下面显示你的笔记和「收藏于 / 当时版本」，没写的可以就地补写。

</td>
</tr>
</table>

## 🗂 管理页

点击工具栏图标打开，或在地址栏输入 `gs` + 空格 + 关键词直接搜索。

| | |
|---|---|
| 🗂 **多级分类 / 标签 / 语言 / 平台** | 分类不限层级，侧栏分类树可折叠；多维筛选 + 多种排序 |
| 👀 **智能视图** | 待补充 · AI 待确认 · 有新版本 · 一年未更新 · 已归档 · 改过名；常用筛选可以存成「智能分类」 |
| ⑂ **Fork 管理** | 顶部一键切到「⑂ Fork」：和上游对比领先 / 落后多少提交，按「有自己的改动 / 落后上游 / 从未修改 / 上游已归档」分组，同一套主题和配色 |
| 📖 **README 抽屉** | 点卡片在右侧直接读 README、编辑笔记、取消 / 重新 Star |
| 🔔 **新版本提醒 / 健康度** | 对比 Star 时的版本和最新 release；标出已归档、一年没提交的项目 |
| 🔀 **改名识别** | Star 之后仓库改名或转移，笔记自动跟过去，用旧名字也能搜到 |
| ⇣ **导入历史 Star** | 一键拉取以前的全部 Star（带真实 Star 时间），没写笔记的进入「待补充」 |
| ⬇ **导出** | Markdown / JSON，随时带走 |
| ⌨ **快捷键** | `/` 搜索 · `j` `k` 选择 · `o` 打开 · `e` 编辑 · `s` Star · `v` 换排版 · `?` 帮助 |

### 🎨 8 套整页主题 × 7 套配色 × 明暗

主题决定的是**整个页面怎么排**，不只是换颜色：

<table>
<tr>
<td width="50%"><img src="docs/images/notch-light.jpg" alt="凹角" /><br/><b>🔘 凹角</b>：卡片一角向内凹陷，项目头像嵌在凹槽里</td>
<td width="50%"><img src="docs/images/inbox-light.jpg" alt="收件箱" /><br/><b>📥 收件箱</b>：导航 / 列表 / 常驻详情三栏，逐个整理最顺手</td>
</tr>
<tr>
<td><img src="docs/images/gallery-light.jpg" alt="画廊" /><br/><b>🖼 画廊</b>：用仓库预览图做封面的大卡片</td>
<td><img src="docs/images/board-light.jpg" alt="看板" /><br/><b>🗂 看板</b>：按一级 / 两级分类分列</td>
</tr>
<tr>
<td><img src="docs/images/timeline-light.jpg" alt="时光轴" /><br/><b>🕰 时光轴</b>：按 Star 月份回顾，左侧年月索引</td>
<td><img src="docs/images/spotlight-light.jpg" alt="聚光灯" /><br/><b>🔦 聚光灯</b>：搜索为中心的极简页</td>
</tr>
</table>

另外两套：🧰 **工作台**（就是顶部大图：顶栏 + 侧栏 + 卡片墙 / 表格，功能最全）、🧩 **磁贴**（头像色晕铺满卡片顶部）。

<table>
<tr>
<td width="34%"><img src="docs/images/appearance.jpg" alt="外观设置" /></td>
<td valign="top">

**右上角「外观」带缩略图切换**

- 8 套排版主题
- 7 套配色：星云紫、深海蓝、森林绿、日落橙、玫瑰红、GitHub 蓝、石墨灰
- 浅色 / 深色 / 跟随系统，每套配色都适配
- GitHub 页面上的弹窗和笔记卡片也跟着换色

想自己做一套主题？复制 `src/themes/_template`，用现成的积木拼，框架自动发现，见 [主题开发指南](src/themes/README.md)。

</td>
</tr>
</table>

## 🤖 让 AI 帮你整理（可以不给令牌）

<table>
<tr>
<td width="48%"><img src="docs/images/ai-mcp.jpg" alt="AI 整理" /></td>
<td valign="top">

通过 [MCP](mcp/README.md)，本机的 AI 编程工具（Claude Code、Codex CLI、Cursor、Gemini CLI、Windsurf、VS Code……）可以读写你的收藏：读 README、补写描述、归类、打标签。

**最省事的方式**：在设置页选择你用的 AI 工具，复制「一键配置」和「一键整理」两段提示词发给它，剩下的它自己完成；还没装插件的话，用 [安装 · 方式三](#方式三交给-ai-帮你装) 的提示词，一次连插件带 MCP 全部装好。然后还可以直接问「我 Star 过哪些做限流的 Go 库？」。

- **免令牌**：AI 只读写你本机克隆的笔记仓库文件夹，推送用你电脑上已有的 git 登录
- **不覆盖你写的内容**：AI 写的描述标为「🤖 待确认」，你确认后才算数

</td>
</tr>
</table>

## 🌐 多平台

在设置页「平台账号」里添加，浏览器会只申请那一个网址的访问权限：

| 平台 | 项目页笔记 | Star 弹窗 | 导入历史 Star | 当笔记仓库 | 令牌权限 |
|---|:-:|:-:|:-:|:-:|---|
| GitHub | ✓ | ✓ | ✓ | ✓（一次同步 1 个提交） | Contents 读写（只选笔记仓库）+ Starring |
| Gitee | ✓ | ✓ | ✓ | ✓（每个文件 1 个提交） | `user_info`、`projects` |
| GitLab（含自建） | ✓ | ✓ | ✓ | ✓（一次同步 1 个提交） | `api` |
| Gitea / Forgejo / Codeberg | ✓ | ✓ | ✓ | ✓（一次同步 1 个提交） | user、repository 读写 |

**每个平台的笔记存到哪里由你决定**，例如：

```
GitHub ─┐
        ├──→  GitHub 上的 my-github-stars（私有）
Gitee  ─┘
公司 GitLab ──→  公司 GitLab 上的 zhangsan/my-stars（不出公司网络）
Codeberg   ──→  只存本机
```

改了存储位置，已有笔记会自动写到新位置。

## 🔒 数据存在哪

```
my-github-stars/              ← 你自己的仓库（建议私有；设为公开就成了可以分享的收藏清单）
├── README.md                 ← 自动生成：按分类列出全部项目，打开仓库就能读
└── repos/
    ├── gofiber__fiber.json   ← GitHub 项目：每个一个文件（描述、分类、标签、Star 时间、当时版本）
    ├── gitee/
    │   └── dromara__hutool.json
    └── gitlab@git.company.com/
        └── infra__deploy-tools.json
```

- **本地优先**：先存浏览器，再在后台同步；离线也能用
- 每次同步合并成**一个提交**（导入 1000 个 Star 也只有 1 个 commit），多设备 / AI 的修改按时间自动合并
- 纯 JSON，随时可以用脚本处理，或迁移到别的工具

## 📦 安装

### 方式一：一条命令安装（推荐）

**macOS / Linux**（终端）：

```bash
curl -fsSL https://raw.githubusercontent.com/xzghua/stardesk/master/scripts/install.sh | sh
```

**Windows**（PowerShell）：

```powershell
irm https://raw.githubusercontent.com/xzghua/stardesk/master/scripts/install.ps1 | iex
```

命令会下载最新版，解压到 `~/StarDesk`（Windows 是 `%USERPROFILE%\StarDesk`）。然后：

1. 打开 `chrome://extensions`（Edge：`edge://extensions`），开启右上角「开发者模式」
2. 点「加载已解压的扩展程序」，选择 `~/StarDesk` 文件夹
3. 首次安装会自动打开**设置向导**：创建笔记仓库 → 创建令牌 → 导入历史 Star，大约 2 分钟

**以后更新**：有新版本时，管理页右上角和工具栏图标会提示。再运行一次同一条命令，然后在提示里点「⟳ 重新加载插件」就好，笔记和设置都不会丢。

> 不想用命令？到 [Releases](https://github.com/xzghua/stardesk/releases/latest) 下载 `stardesk-<版本>-chrome.zip`，解压到一个固定文件夹，同样「加载已解压的扩展程序」；更新时解压覆盖，再点「重新加载插件」。

### 方式二：从源码构建

需要 Node.js 20+ 和 pnpm：

```bash
git clone https://github.com/xzghua/stardesk.git
cd stardesk
pnpm install
pnpm build          # 产物在 dist/chrome-mv3；Edge 用 pnpm build:edge；打 zip 包用 pnpm zip
```

然后同上，「加载已解压的扩展程序」选择 `dist/chrome-mv3`。更新代码重新构建后，同样要在 `chrome://extensions` 里点刷新 ⟳，并刷新已打开的项目页。

### 方式三：交给 AI 帮你装

把下面这段提示词复制给你常用的 AI 编程工具（Claude Code、Codex CLI、Cursor、Gemini CLI、Windsurf、VS Code Copilot……任意一个能执行命令的 agent 都行）。它会帮你构建插件、配置 AI 整理（MCP），只在需要你在浏览器里点一下时停下来。

<details>
<summary><b>📋 展开复制提示词</b></summary>

```text
请帮我安装并配置 StarDesk（https://github.com/xzghua/stardesk，一个记录 Star 笔记的浏览器插件 + MCP 服务）。
全程自动完成，不用逐步问我确认；只有需要我在浏览器里操作、或需要我提供信息时才停下来，说清楚要我做什么。

1. 检查本机是否有 node（版本 ≥ 20）、pnpm、git；缺 pnpm 就执行 `npm i -g pnpm`，缺 node / git 就告诉我怎么装。
2. 源码目录用 ~/stardesk：不存在就执行 `git clone https://github.com/xzghua/stardesk.git ~/stardesk`，已存在就执行 `git -C ~/stardesk pull`。
3. 构建浏览器插件：`pnpm -C ~/stardesk install && pnpm -C ~/stardesk build`，确认生成了 ~/stardesk/dist/chrome-mv3/manifest.json。
4. 告诉我在浏览器里这样做，然后等我回复「好了」：
   打开 chrome://extensions（Edge 是 edge://extensions）→ 打开右上角「开发者模式」→「加载已解压的扩展程序」→ 选择 ~/stardesk/dist/chrome-mv3（给出绝对路径）；
   插件会自动打开设置向导，按向导创建笔记仓库和令牌（令牌由我自己填，不要让我把令牌发给你）。
5. 问我笔记仓库的地址（形如 你的用户名/my-github-stars）。把它克隆到 ~/my-github-stars；已存在就 `git -C ~/my-github-stars pull`。用 git 自带的登录，不需要令牌。
6. 构建 MCP 服务：`pnpm -C ~/stardesk/mcp install && pnpm -C ~/stardesk/mcp build`，确认生成了 ~/stardesk/mcp/dist/index.js。
7. 把 MCP 服务注册到你（当前正在运行的这个 AI 工具）自己的 MCP 配置里，保留已有配置，路径都写成绝对路径（不要用 ~ 或 $HOME）：
   名字 stardesk；命令 node；参数 [<~/stardesk/mcp/dist/index.js 的绝对路径>]；环境变量 STARS_DIR=<~/my-github-stars 的绝对路径>。
   不确定你的配置文件在哪，就先告诉我你是哪个工具、打算怎么配，再动手。配置后如果需要重启你，告诉我。
8. 配置生效后调用 stardesk 的 list_categories 确认能用，然后整理我的收藏：
   循环调用 search_stars(needs_note=true, limit=20) 取一批还没写笔记的项目，直到没有剩余；
   每个项目调用 get_readme(max_chars=8000)，写 1–2 句中文描述（它是什么、什么场景用，不要营销腔），
   分类优先复用已有的（没有合适的再新建，用 / 分层，最多两级，如 后端/Go），1–3 个简短标签；
   每 10 个调用一次 update_notes 提交，不要设置 overwrite（不要覆盖我自己写的内容）。
9. 全部完成后汇总：装好了什么、整理了多少个项目、新建了哪些分类、哪些项目信息不足被跳过。
```

</details>

<details>
<summary><b>GitHub 令牌需要哪些权限</b></summary>

创建 [Fine-grained token](https://github.com/settings/personal-access-tokens/new)：

- **Repository access** → Only select repositories → 只选你的笔记仓库
- **Repository permissions → Contents**：Read and write
- **Account permissions → Starring**：Read and write（导入历史 Star、在插件里取消 Star 用）

Fork 管理看公开 Fork 直接用这个令牌；要看私有 Fork 或一键同步上游，在设置页另配一个只读 / 读写令牌（主令牌保持最小权限）。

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
│   ├── sync.ts           #   同步：按存储位置分组，增量拉取 + 一次提交推送
│   ├── accounts.ts       #   平台账号、存储位置、来源 → 存储映射
│   ├── forges/           #   Gitee / GitLab / Gitea 客户端
│   ├── forks.ts          #   Fork 和上游对比
│   └── selectors.ts      #   GitHub 页面选择器（GitHub 改版时改这里）
├── entrypoints/
│   ├── background.ts     # 监听 Star、采集元数据、同步
│   ├── github.content/   # GitHub 页面：弹窗、笔记卡片、Stars 列表、Fork 字段
│   ├── forge.content/    # Gitee / GitLab / Gitea 页面（按授权的网址动态注入）
│   ├── dashboard/        # 管理页（数据、筛选、快捷键；样子交给主题）
│   └── options/          # 设置向导与设置页
├── themes/               # 整页主题，一个主题一个文件夹
└── ui/                   # 共享组件、配色、图标
mcp/                      # MCP 服务（独立 npm 包）
```

## 🤝 参与贡献

最欢迎的贡献是**新的排版主题**：复制 `src/themes/_template`，用现成的积木（顶栏、侧栏、分类树、卡片墙、看板、详情面板……）拼出你喜欢的页面，框架会自动发现，不需要改其他代码。详见 [主题开发指南](src/themes/README.md)。

也欢迎 Issue 和 PR：平台改版导致卡片不显示、新平台支持、功能建议、翻译等。

## 🗺 路线图

- [x] Star / Fork 时记笔记，项目页显示卡片，Stars 列表页增强
- [x] 多级分类、标签、导入历史 Star、新版本提醒、健康度、改名识别
- [x] 8 套整页主题、7 套配色、明暗模式
- [x] MCP：AI 整理，支持免令牌
- [x] Gitee、GitLab（含自建）、Gitea / Forgejo / Codeberg；每个平台单独选择存储位置
- [x] Fork 管理：和上游对比、分组、同步上游
- [x] Release 提供浏览器插件安装包
- [ ] 上架 Chrome / Edge 应用商店，发布 MCP 到 npm
- [ ] Firefox 版本
- [ ] 更多社区主题

## 📄 License

[MIT](LICENSE) —— 随便用、随便改，欢迎回馈。
