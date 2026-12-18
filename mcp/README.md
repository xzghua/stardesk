# stardesk-mcp

「StarDesk」浏览器插件的 MCP 服务：让本地 AI 助手（Claude Code、Cursor、Claude Desktop 等）**搜索**你的 Star 收藏，并帮你**整理**——补写描述、归类、打标签。

数据就在你自己的笔记仓库（默认 `my-github-stars`）里：

- `repos/{owner}__{repo}.json`：每个 Star 的项目一条记录
- `README.md`：自动生成的索引

MCP 服务读写这个仓库（本地 clone + 系统 git，或 GitHub API）；浏览器插件每 5 分钟拉取一次远端变化，按更新时间合并，所以 AI 整理的结果会自动出现在插件里。

## 可以问什么

- 「我收藏过哪些做 RAG 的项目？」
- 「列出我 Star 过的 Rust 命令行工具」
- 「我的收藏都有哪些分类？各有多少？」
- 「帮我把还没写描述的 Star 整理一下」
- 「vercel/next.js 我当时 Star 的是哪个版本？我写了什么笔记？」
- 「把 AI 分类下的项目再细分一下，用 AI/xxx 的二级分类」

## 配置：三种方式，任选其一

| 方式 | 需要给 MCP 服务令牌吗 | 环境变量 |
| --- | --- | --- |
| **1. 本地 clone（推荐）** | **不需要** | `STARS_DIR` |
| 2. gh CLI | 不需要手动提供（借用 `gh auth login` 的登录凭证） | `STARS_REPO` |
| 3. 令牌 | 需要 | `GITHUB_TOKEN` + `STARS_REPO` |

同时配置了多个时，优先级为 `STARS_DIR` > `GITHUB_TOKEN` > gh CLI。配置有误时服务会在 stderr 打印原因并退出。

### 方式一：本地 clone（推荐，不用给令牌）

先把笔记仓库 clone 到本地，再让 MCP 服务读写这个文件夹：

```bash
git clone git@github.com:<你>/my-github-stars.git ~/my-github-stars

pnpm -C mcp install && pnpm -C mcp build   # 构建一次
claude mcp add stardesk -e STARS_DIR=$HOME/my-github-stars -- node <项目路径>/mcp/dist/index.js
```

工作方式：

- **读**：最多每 30 秒执行一次 `git pull --rebase --autostash`，然后读取 `repos/*.json`。离线或没有上游时直接使用本地文件，工具结果里会带上 `sync_warning` 说明。
- **写**（`update_notes`）：写入变化的 `repos/*.json` 并重新生成 `README.md`，`git commit -m "agent: 整理 N 个项目"`，然后 `git push`。只提交这些文件，不会带上你在这个目录里的其他改动。
- **推送被拒**（插件刚好也推送了）：撤回本次提交、重新拉取，基于最新内容重新应用（你刚在插件里写的描述依然受保护），最多重试 3 次。
- **推送失败**（离线、凭证失效）：提交保留在本地，结果里 `pushed: false` 并附 `warning` 说明；之后在该目录执行 `git pull --rebase && git push` 即可。
- `get_readme` 不带令牌，直接读取 `raw.githubusercontent.com`（不占 GitHub API 限流）。
- 推送用的是你电脑上已有的 git 凭证（SSH key、credential helper 或 `gh auth`）。服务设置了 `GIT_TERMINAL_PROMPT=0` 且不占用终端，凭证不可用时直接报错，不会卡住等待输入。

STARS_DIR 必须是绝对路径（`~/` 开头也可以），并且是仓库根目录。

### 方式二：gh CLI

已经用 [GitHub CLI](https://cli.github.com/) 登录过（`gh auth login`）的话，只需告诉服务仓库名，服务启动时通过 `gh auth token` 取得登录凭证：

```bash
claude mcp add stardesk -e STARS_REPO=owner/my-github-stars -- node <项目路径>/mcp/dist/index.js
```

启动日志（stderr）会显示「使用 gh CLI 的登录凭证」。gh 没安装或没登录时会报错并列出三种配置方式。

### 方式三：令牌

| 变量 | 说明 |
| --- | --- |
| `GITHUB_TOKEN` | 与插件相同的 fine-grained 令牌：对笔记仓库有 **Contents 读写** 权限（公开仓库默认可读，用于读取 README） |
| `STARS_REPO` | 笔记仓库，格式 `owner/name`，如 `octocat/my-github-stars` |

```bash
claude mcp add stardesk \
  -e GITHUB_TOKEN=github_pat_xxx \
  -e STARS_REPO=owner/my-github-stars \
  -- node <项目路径>/mcp/dist/index.js
```

发布到 npm 后，可以把 `node <项目路径>/mcp/dist/index.js` 换成 `npx -y stardesk-mcp`。

### 三种方式的安全区别

- **本地 clone**：MCP 服务手里没有任何 GitHub 凭证，只能读写你指定的那个本地文件夹；同步由系统 git 用你已有的凭证完成，范围就是这个仓库的 remote。所有改动都是本地可见的普通提交，推送前也可以自己检查。
- **gh CLI**：服务拿到的是 gh 的登录凭证，权限通常覆盖你账号下的所有仓库（取决于 `gh auth login` 时的授权范围）。服务只会访问 `STARS_REPO` 和公开仓库的 README，但凭证本身的权限比方式三大。
- **令牌**：可以用 fine-grained 令牌把权限限制到只有这一个仓库的 Contents 读写。

### Claude Desktop / Cursor

Claude Desktop 编辑 `claude_desktop_config.json`，Cursor 编辑 `~/.cursor/mcp.json`（或项目内 `.cursor/mcp.json`）：

```json
{
  "mcpServers": {
    "stardesk": {
      "command": "node",
      "args": ["/abs/path/stardesk/mcp/dist/index.js"],
      "env": {
        "STARS_DIR": "/Users/you/my-github-stars"
      }
    }
  }
}
```

gh CLI 方式把 `env` 换成 `{ "STARS_REPO": "owner/my-github-stars" }`；令牌方式再加上 `"GITHUB_TOKEN": "github_pat_xxx"`。注意 GUI 应用启动的进程不一定继承你终端里的 `PATH` / ssh-agent，本地 clone 方式推送失败时，检查 git 能否在不交互的情况下推送（例如 SSH key 已加入 ssh-agent / macOS 钥匙串）。

## 工具

| 工具 | 作用 | 主要参数 |
| --- | --- | --- |
| `list_categories` | 全部分类、标签及数量；总数、待补充（没写描述）、待确认（AI 写的）数量 | — |
| `search_stars` | 搜索 / 筛选收藏（也匹配仓库改名前的旧名），按最近 Star 时间倒序 | `query`（空格分隔 = 同时包含）、`category`（含子分类）、`tag`、`language`、`status`（默认不含已取消 Star）、`needs_note`、`limit`（默认 30，最多 200） |
| `get_repo` | 某个项目的完整记录：描述、分类、标签、Star/Fork 历史、Star 时的版本快照 | `full_name` |
| `get_readme` | 读取**任意公开仓库**的 README 原文，过长会截断并明确标注 | `full_name`、`max_chars`（默认 15000，最多 60000） |
| `update_notes` | 批量写入描述 / 分类 / 标签，合并为**一次提交**并重新生成 README | `updates`（1–50 条）、`overwrite`（默认 false） |

`query` 在项目名、你的描述、分类、标签、仓库简介和 topics 中做不区分大小写的匹配。

## 一键整理：`organize_stars` 提示词

服务内置一个提示词，引导 AI 按固定流程整理还没写描述的项目：先看已有分类 → 找出待整理的项目 → 逐个读 README → 写 1–2 句中文描述（是什么、什么时候用）→ 优先复用已有分类，必要时新建（最多两级，如 `AI/评测`）→ 1–3 个标签 → 每批 ≤10 个提交 → 最后汇总整理了什么、新建了哪些分类。

在 Claude Code 中输入：

```
/mcp__stardesk__organize_stars
```

可选参数：`limit`（本次最多整理多少个，默认 20）、`category_hint`（优先整理 / 归入的方向，如 `AI`）。例如：

```
/mcp__stardesk__organize_stars 50 AI
```

其他客户端（Claude Desktop、Cursor）一般在提示词 / 斜杠菜单里选择 `organize_stars`。

## 安全说明

- **不会覆盖你自己写的内容**：你亲手写过的描述、已经设置的分类，AI 默认不会改动（`update_notes` 结果中的 `skipped` 会列出被保护的字段）；标签只会合并、不会删除。只有你明确要求、AI 传入 `overwrite: true` 时才会覆盖。
- **AI 写的描述需要你确认**：AI 写入的描述在插件中显示为「待确认」，在笔记仓库 README 中标记为 🤖 AI 整理；你在插件里编辑或确认后才算你自己的内容。
- **不会新增或删除收藏**：只修改笔记仓库里已有的记录；不在收藏中的项目会返回 `not_found`。Star / 取消 Star 仍由插件记录。
- **只访问你配置的仓库**：写操作只针对 `STARS_DIR`（本地 clone）或 `STARS_REPO`；`get_readme` 只读取公开仓库的 README。
- 所有修改都是笔记仓库里的普通 git 提交（提交信息 `agent: 整理 N 个项目`），可以随时在 GitHub 上查看或回滚。

## 开发

```bash
pnpm -C mcp install
pnpm -C mcp typecheck
pnpm -C mcp build        # 输出 mcp/dist/index.js
pnpm test                # 在仓库根目录运行，含 tests/mcp-*.test.ts
```

MCP 服务复用插件 `src/core` 中的纯逻辑（记录合并规则、AI 写入规则、README 生成、GitHub API 封装），构建时由 esbuild 打包进 `dist/index.js`。
