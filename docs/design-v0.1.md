# GitHub Star 笔记插件 — v0.1 设计文档

> 状态：待确认 · 2026-12-17

## 1. 目标与范围

**一句话**：Star / Fork 一个 GitHub 项目时，顺手写下"这是什么、归哪类"；以后再打开这个项目，页面上直接看到自己写的内容。数据存本机，并同步到自己的 GitHub 私密仓库。

### v0.1 做

| # | 功能 | 说明 |
|---|---|---|
| F1 | Star 后弹出笔记框 | 不拦截原生 Star；确认 Star 成功后弹出：描述、分类 |
| F2 | 项目页笔记卡片 | 已记录的项目，在 About 栏上方显示分类、描述、Star 时间、版本 |
| F3 | Fork 页附加字段 | Fork 页面 Description 下方加"我的描述 / 分类" |
| F4 | 本机存储 + 同步私密仓库 | 本地优先；后台队列提交到私密仓库，失败重试 |
| F5 | 设置页 | 填令牌、私密仓库名，测试连接 |
| F6 | 简易列表页 | 按分类浏览全部记录、搜索、编辑 |

### v0.1 不做（后续版本）

历史 Star 批量补录、集合 / 标签、主题系统、版本更新提醒、AI 摘要、油猴版、Firefox。

## 2. 技术选型

| 项 | 选择 | 理由 |
|---|---|---|
| 插件框架 | WXT（Manifest V3） | 多浏览器、HMR、目录即入口 |
| 语言 | TypeScript | |
| 页面内 UI | Preact + Shadow DOM | 体积小；样式与 GitHub 隔离 |
| 列表页 / 设置页 | Preact（与页面内共用组件） | |
| 本地存储 | IndexedDB（Dexie） | |
| GitHub 调用 | 原生 fetch 薄封装 | 只用到 6 个接口，不引 Octokit |
| 解压 | fflate | 新设备首次拉取私密仓库 zipball |

## 3. 架构

```
┌────────────── github.com 标签页 ──────────────┐
│ content script (github.content)               │
│  · 笔记弹窗 (Shadow DOM, 锚定 Star 按钮)       │
│  · 笔记卡片 (插在 About 上方, 被 React 刷掉就补) │
│  · Fork 页附加字段                              │
└───────────────▲───────────────┬───────────────┘
   runtime 消息 │               │ 保存/读取
┌───────────────┴───────────────▼───────────────┐
│ background (service worker)                    │
│  · webRequest 监听 POST /{o}/{r}/star|unstar   │
│  · 采集仓库元数据 (repo / release / commit)     │
│  · 同步队列 → 私密仓库 (Contents API)           │
└───────────────┬───────────────────────────────┘
                │ IndexedDB (Dexie)
        repos · categories · outbox · kv
                │
     dashboard.html / options.html（插件内页面）
```

**原则**：页面只负责展示；"是否 Star 成功"以网络请求为准；所有 GitHub DOM 选择器集中在 `core/selectors.ts`。

## 4. 关键流程

### 4.1 Star 识别（实测结论）

实测 `RapidAI/LLM-EXAM`：

- 点击后 **24ms** 按钮 `aria-label` 就从 `Star X` 变成 `Unstar X`（乐观更新，此时请求未返回）→ **不能用按钮状态判断成功**。
- 实际请求：`POST /{owner}/{repo}/star`（200，约 0.5s）、`POST /{owner}/{repo}/unstar`（200，约 0.7s）。Trending 页旧表单也提交到同样地址。
- Star 成功后页面会重新拉取 `/_serverFn/...`（`overviewData`、`_sidebar/about`），侧栏会被重新渲染。

**方案**：

```
background:
  chrome.webRequest.onCompleted
    urls: ["https://github.com/*/*/star", "https://github.com/*/*/unstar"]
    过滤: method == POST && statusCode == 200
          && owner 不在保留路径中（topics、orgs、settings、…）
  → star:   写入/更新记录 status=starred, starredAt=now
            异步采集元数据（4.4）
            tabs.sendMessage(tabId, {type:"STARRED", repo})
  → unstar: status=unstarred, unstarredAt=now（不弹窗、不删笔记）

content:
  收到 STARRED → 在 [data-testid="star-button"] 下方弹出笔记框
  若找不到按钮（如 Trending 列表）→ 在点击位置附近弹出；再不行则右上角固定弹出
```

页面内同时用捕获阶段监听点击，**只用来记录点击坐标**，帮助弹窗定位。

### 4.2 笔记弹窗

- 字段：**描述**（多行，预填仓库简介，可改）、**分类**（下拉 + 可直接输入新分类，用 `/` 表示层级，如 `AI/评测数据集`）。
- 只读信息：Star 时间、版本、语言（元数据采集完成后填上）。
- 保存 → 写 IndexedDB → 加入 outbox → 关闭。关闭不保存 → 记录保留，`note` 为空，卡片提示"待补充"。
- 快捷键：`Cmd/Ctrl+Enter` 保存，`Esc` 关闭。

### 4.3 笔记卡片

插入位置（按优先级）：

1. 可见的 About 区块之前：`[class*="sidebarSection"]` 中 `h2` 文本为 `About` 且 `getBoundingClientRect().width > 0` 的那一个（页面上有一份窄屏用的隐藏副本，要排除）。
2. 窄屏：`[data-testid="repo-header-actions"]` 所在头部的下方，显示为一行。
3. 都找不到：右下角浮动小卡片。

显示规则：

| 本地记录 | 按钮状态 | 显示 |
|---|---|---|
| 有，starred / forked | — | 完整卡片（分类、描述、Star 时间、当时版本） |
| 有，unstarred | — | 灰色卡片，标注"已取消 Star" |
| 无 | `aria-label` 以 `Unstar` 开头 | "已 Star，还没写描述"→ 点击打开弹窗 |
| 无 | 未 Star | 不显示 |

稳定性：MutationObserver 监听 `document.body`，节点带 `data-gsn-card` 标记，丢失就重新插入（加防抖），保证插入不会重复；同时监听 `navigation` 的 `navigate` 事件，用来处理站内跳转。

### 4.4 元数据采集（background，异步）

| 字段 | 接口 |
|---|---|
| repoId、description、language、topics、stars、license、defaultBranch、archived | `GET /repos/{o}/{r}` |
| version.tag | `GET /repos/{o}/{r}/releases/latest`（404 则为空） |
| version.sha | `GET /repos/{o}/{r}/commits/{defaultBranch}`（只在没有 release 时请求） |

### 4.5 Fork

1. 在 `/{o}/{r}/fork` 页面的 Description 字段下方插入"我的描述 / 分类"。
2. 在捕获阶段监听表单提交，把填写内容存入 `kv.pendingFork[{o}/{r}]`（10 分钟内有效）。
3. 页面跳转到 `/{me}/{name}` 后，调用 `GET /repos/{me}/{name}`，确认 `parent.full_name` 等于源仓库，然后写入记录：`actions` 追加 fork，`forkFullName` 设为 fork 后的仓库名。
4. 原仓库和 fork 后的仓库页面都显示同一张卡片：通过 `forkFullName` 反查。

> Fork 提交请求的具体地址未实测（需要真的 fork 一次），所以 v0.1 不依赖它。

## 5. 数据模型

### 5.1 单个项目（`repos/{owner}__{repo}.json`）

```json
{
  "schema": 1,
  "repoId": 123456789,
  "fullName": "RapidAI/LLM-EXAM",
  "status": "starred",
  "note": "大模型中文测试题库，做模型对比时可以用",
  "category": "AI/评测数据集",
  "actions": [
    { "type": "star", "at": "2026-12-17T03:20:11Z" },
    { "type": "fork", "at": "2026-12-18T08:00:00Z", "forkFullName": "me/LLM-EXAM" }
  ],
  "snapshot": {
    "capturedAt": "2026-12-17T03:20:12Z",
    "description": "大模型中文测试题库-民间版本",
    "language": "Python",
    "topics": ["llm", "benchmark"],
    "stars": 130,
    "license": "Apache-2.0",
    "defaultBranch": "main",
    "archived": false,
    "version": { "tag": "v1.2", "sha": null }
  },
  "createdAt": "2026-12-17T03:20:11Z",
  "updatedAt": "2026-12-17T03:21:40Z"
}
```

- **主键**：`repoId`，仓库改名或转移后不变。文件名用 `fullName` 方便人读；检测到改名时移动文件。
- `snapshot` 只在第一次 Star 时写入，之后不覆盖，作为"当时的版本"。
- `status`: `starred | unstarred | forked`（只 fork 没 star）。

### 5.2 分类（`meta/categories.json`）

```json
{ "schema": 1, "categories": [ { "path": "AI/评测数据集", "order": 0 } ] }
```

只记录排序等附加信息；分类列表以各项目里的 `category` 为准汇总，这个文件只补充元数据。

### 5.3 本地 IndexedDB

| 表 | 主键 | 用途 |
|---|---|---|
| `repos` | `repoId`（加 `fullName` 索引） | 全部记录 |
| `categories` | `path` | 分类元数据 |
| `outbox` | 自增 | 待同步操作 `{path, op, enqueuedAt, tries}` |
| `kv` | key | 远端文件 sha 缓存、pendingFork、上次同步时间 |

## 6. 私密仓库与同步

### 6.1 目录

```
my-github-stars/            (private)
├── README.md               由插件生成：按分类列出全部项目（在 GitHub 上直接可读）
├── meta/categories.json
└── repos/
    ├── RapidAI__LLM-EXAM.json
    └── vuejs__core.json
```

### 6.2 同步策略（本地优先）

- **写**：每次保存，在 outbox 里加一条 → background 逐条执行 `PUT /repos/{me}/{store}/contents/repos/{file}`（带缓存的 sha）。
  - `409/422`（sha 过期）：`GET` 远端文件 → 按 `updatedAt` 合并，较新的一方胜出 → 重新 PUT。
  - 网络错误或 5xx：指数退避重试；用 `chrome.alarms` 每 5 分钟唤醒一次处理队列。
  - commit message：`star: RapidAI/LLM-EXAM` / `note: RapidAI/LLM-EXAM`。
- **读（新设备或首次）**：`GET /repos/{me}/{store}/zipball` → 用 fflate 解压 → 整体导入 IndexedDB。之后只做增量：比较 `GET /repos/{me}/{store}/commits?since=` 或 tree sha。
- **README 生成**：防抖 1 分钟，合并成一次提交。

### 6.3 令牌（Fine-grained PAT）

| 设置 | 值 |
|---|---|
| Repository access | Only select repositories → 私密仓库 |
| Repository permissions | Contents: Read and write（Metadata: Read 自动包含） |
| Account permissions | 无（v0.2 补录时再加 Starring: Read） |

- 细粒度令牌默认能只读访问所有公开仓库，元数据采集够用。
- 私密仓库由用户手动创建，设置页给出步骤指引；插件不申请创建仓库的权限。
- 令牌存在 `chrome.storage.local`（明文）。设置页要提示这一点，强调权限最小化。

## 7. 插件权限（manifest）

```json
{
  "permissions": ["storage", "unlimitedStorage", "webRequest", "alarms"],
  "host_permissions": [
    "https://github.com/*",
    "https://api.github.com/*",
    "https://codeload.github.com/*"
  ]
}
```

## 8. 选择器清单（`core/selectors.ts`，2026-12-17 实测）

| 用途 | 选择器 | 备注 |
|---|---|---|
| Star 按钮 | `button[data-testid="star-button"]` | `aria-label`: `Star o/r` / `Unstar o/r` |
| Star 列表下拉 | `[data-testid="star-dropdown-button"]` | v0.1 不用 |
| Fork 按钮 | `a[data-testid="fork-button"]` | href=`/o/r/fork` |
| 头部操作区 | `[data-testid="repo-header-actions"]` | 窄屏卡片定位 |
| About 区块 | `[class*="sidebarSection"]` + `h2` 文本 `About` + 可见 | 没有 testid；类名是 CSS Module 哈希 |
| Trending Star | `form.js-social-form[action$="/star"]` | 旧表单 |
| 当前用户 | `meta[name="user-login"]` | |
| Fork 页表单 | 含 `Repository name` / `Description` 标签的 `form` | React 表单，没有 action |

说明：
- 仓库代码页（TanStack Start 框架，暴露 `__TSR_ROUTER__`）和 Issues 页之间是整页刷新。
- Issues / PR 页没有 Star 按钮。
- 页面上 Primer CSS 变量约有 1351 个，卡片样式统一用 `var(--bgColor-default)` 等变量。

## 9. 目录与文件清单

```
github-star/
├── wxt.config.ts
├── package.json
├── docs/design-v0.1.md
├── core/
│   ├── model.ts          类型定义 + schema 版本
│   ├── db.ts             Dexie 表
│   ├── github-api.ts     6 个接口的 fetch 封装
│   ├── repo-meta.ts      元数据采集
│   ├── sync.ts           outbox、合并、zipball 导入、README 生成
│   ├── selectors.ts      GitHub DOM 选择器
│   └── messages.ts       background ↔ content 消息类型
├── entrypoints/
│   ├── background.ts     webRequest、alarms、消息路由
│   ├── github.content/
│   │   ├── index.ts      挂载、导航监听
│   │   ├── NotePopup.tsx
│   │   ├── NoteCard.tsx
│   │   └── fork-page.ts
│   ├── options/          令牌、私密仓库、测试连接
│   └── dashboard/        分类树 + 列表 + 搜索 + 编辑
└── ui/                   共享组件（CategoryPicker 等）+ primer 变量样式
```

## 10. 验收标准

1. 在 `RapidAI/LLM-EXAM` 点 Star：GitHub 显示 Starred（原生行为不变），1 秒内弹出笔记框；填写并保存后，私密仓库出现 `repos/RapidAI__LLM-EXAM.json`。
2. 刷新页面：About 上方显示卡片，内容与填写的一致；点 Star 后侧栏重新渲染，卡片仍在。
3. 断网时保存：卡片立即显示；恢复网络后 5 分钟内同步成功。
4. 点 Unstar：不弹窗，卡片变灰，私密仓库里的 `status` 变为 `unstarred`。
5. 在 Trending 页点 Star：同样弹出笔记框。
6. 清空插件数据后重新填写令牌：从私密仓库恢复全部记录。
7. 暗色模式下卡片和弹窗颜色正常。

## 11. 待确认

1. 私密仓库默认名 `my-github-stars` 是否可以？
2. 第一版界面只做中文是否可以？
3. 浏览器先只支持 Chrome / Edge 是否可以？
