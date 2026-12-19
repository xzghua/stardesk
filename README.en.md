<div align="center">

<img src="docs/images/logo.svg" width="88" alt="StarDesk" />

# StarDesk

**Your stars, remembered — never forget why you starred a repo again**

Jot down a line the moment you star a repo, and see your note right on the repo page next time.<br/>
Works with GitHub, Gitee, GitLab (incl. self-hosted) and Gitea / Forgejo / Codeberg. Your data lives only in **your own repo**.

[![download](https://img.shields.io/github/v/release/xzghua/stardesk?label=download&color=7c3aed)](https://github.com/xzghua/stardesk/releases/latest)
[![license](https://img.shields.io/badge/license-MIT-2563eb)](LICENSE)
[![open source](https://img.shields.io/badge/100%25-open%20source-16a34a)](#-highlights)
[![platforms](https://img.shields.io/badge/GitHub%20·%20Gitee%20·%20GitLab%20·%20Gitea-supported-0ea5e9)](#-multi-platform)
[![Chrome](https://img.shields.io/badge/Chrome%20%2F%20Edge-MV3-0ea5e9)](#-install)
[![MCP](https://img.shields.io/badge/AI-MCP%20ready-10b981)](mcp/README.md)

[简体中文](README.md) · English

<img src="docs/images/workbench-light.jpg" width="880" alt="StarDesk dashboard" />

</div>

> The UI is currently in Chinese. An English UI is on the roadmap — contributions welcome!

## Why

You star hundreds of repos. A few weeks later: *what was this for, and why did I save it?* Stars have no place for a note. StarDesk pops up a small box the moment you star, so you can write down what it is, why you saved it and where it belongs — and shows it on the repo page, the stars list and the dashboard.

## ✨ Highlights

<table>
<tr>
<td width="50%" valign="top">

### 🔓 100% open source, nothing hidden
All code for the extension and the MCP server is in this repo (MIT). No analytics, no tracking, no StarDesk server. The extension only talks to the code hosts you configure (plus this repo's Releases to check for updates). Build it yourself and read every line.

</td>
<td width="50%" valign="top">

### 🔒 Your data stays yours
Notes live in **your own repo** (private recommended) and in your browser. Tokens never leave your browser. Everyone's data is separate — not even the author can see yours.

</td>
</tr>
<tr>
<td valign="top">

### 🔁 One dataset across platforms and devices
Store GitHub and Gitee notes in the same repo, keep company GitLab notes inside the company network. Install on several machines pointing at the same notes repo and they stay in sync; the AI (MCP) reads and writes the same data.

</td>
<td valign="top">

### 🌐 GitHub, Gitee, GitLab, Gitea
Notes on repo pages, a popup when you star, history import — on GitHub, Gitee, GitLab (gitlab.com and self-hosted) and Gitea / Forgejo / Codeberg. Filter by platform in the dashboard.

</td>
</tr>
</table>

### ⭐ Enhances the pages you already use

<table>
<tr>
<td width="58%"><img src="docs/images/repo-card.jpg" alt="Note card on repo page" /></td>
<td width="42%"><img src="docs/images/popup.jpg" alt="Note popup on star" /></td>
</tr>
<tr>
<td valign="top"><b>📌 Note card on the repo page</b> — your category, tags, note and star date above About, plus a hint when a new release is out.</td>
<td valign="top"><b>⭐ Popup when you star</b> — the native star still happens; pick nested categories, add tags, or just close it.</td>
</tr>
</table>

<table>
<tr>
<td width="52%"><img src="docs/images/stars-page.jpg" alt="Enhanced stars page" /></td>
<td width="48%" valign="top">

**📋 Enhanced stars list** (`github.com/you?tab=stars`)

- An overview of your whole collection: total, noted, needs a note, new releases, stale, archived
- Category distribution and top tags — one click to filter in the dashboard
- Search your own notes / categories / tags
- Your note under every repo, editable in place

</td>
</tr>
</table>

## 🗂 Dashboard

Click the toolbar icon, or type `gs` + space in the address bar to search.

- 🗂 **Nested categories, tags, languages, platforms** with multi-filter and sorting
- 👀 **Smart views**: needs a note · AI to review · new release · stale for a year · archived · renamed; save any filter
- ⑂ **Fork management**: switch to "⑂ Fork" at the top — see how far each fork is ahead of / behind upstream, grouped, in the same layout and colors
- 📖 **README drawer**, 🔔 **release alerts & health**, 🔀 **rename detection**, ⇣ **import all past stars**, ⬇ **export** to Markdown / JSON
- ⌨ **Keyboard first**: `/` search · `j` `k` move · `o` open · `e` edit · `s` star · `v` switch layout

### 🎨 8 full-page layouts × 7 color palettes × light/dark

<table>
<tr>
<td width="50%"><img src="docs/images/notch-light.jpg" alt="Notch" /><br/><b>🔘 Notch</b> — the avatar sits in a notch cut into the card</td>
<td width="50%"><img src="docs/images/inbox-light.jpg" alt="Inbox" /><br/><b>📥 Inbox</b> — nav / list / detail panes</td>
</tr>
<tr>
<td><img src="docs/images/gallery-light.jpg" alt="Gallery" /><br/><b>🖼 Gallery</b> — big cards with repo preview images</td>
<td><img src="docs/images/board-light.jpg" alt="Board" /><br/><b>🗂 Board</b> — columns by category</td>
</tr>
<tr>
<td><img src="docs/images/timeline-light.jpg" alt="Timeline" /><br/><b>🕰 Timeline</b> — browse by the month you starred</td>
<td><img src="docs/images/spotlight-light.jpg" alt="Spotlight" /><br/><b>🔦 Spotlight</b> — search-first minimal page</td>
</tr>
</table>

Plus 🧰 **Workbench** (the screenshot at the top) and 🧩 **Tiles**. Every palette supports light / dark / system, and the popup and note cards on repo pages follow your palette too. Build your own layout from `src/themes/_template` — see the [theme guide](src/themes/README.md).

## 🤖 Let AI organize your stars — no token required

Through [MCP](mcp/README.md), local AI coding tools (Claude Code, Codex CLI, Cursor, Gemini CLI, Windsurf, VS Code…) can read READMEs, write notes, categorize and tag. In Settings, pick your tool and copy the two ready-made prompts — the AI does the rest. It works on a local git clone of your notes repo, and AI-written notes are marked "to review" so they never overwrite yours.

## 🌐 Multi-platform

| Platform | Notes on repo page | Star popup | Import stars | As notes repo | Token scopes |
|---|:-:|:-:|:-:|:-:|---|
| GitHub | ✓ | ✓ | ✓ | ✓ (1 commit per sync) | Contents read/write (notes repo only) + Starring |
| Gitee | ✓ | ✓ | ✓ | ✓ (1 commit per file) | `user_info`, `projects` |
| GitLab (incl. self-hosted) | ✓ | ✓ | ✓ | ✓ (1 commit per sync) | `api` |
| Gitea / Forgejo / Codeberg | ✓ | ✓ | ✓ | ✓ (1 commit per sync) | user, repository read/write |

You choose where each platform's notes go — e.g. GitHub + Gitee → a private GitHub repo, company GitLab → a repo on that GitLab, Codeberg → this computer only. Host permissions are requested only for the sites you add.

## 🔒 Where your data lives

```
my-github-stars/              ← your own repo (private recommended)
├── README.md                 ← auto-generated, readable right on the code host
└── repos/
    ├── gofiber__fiber.json   ← one JSON file per GitHub repo
    ├── gitee/…               ← other platforms in sub-folders
    └── gitlab@git.company.com/…
```

Local-first and offline-capable; every sync is a single commit; edits from several devices and the AI are merged by timestamp; plain JSON you can script or migrate any time.

## 📦 Install

**Option 1 — one command (recommended):**

```bash
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/xzghua/stardesk/master/scripts/install.sh | sh
# Windows (PowerShell)
irm https://raw.githubusercontent.com/xzghua/stardesk/master/scripts/install.ps1 | iex
```

It downloads the latest release into `~/StarDesk`. Open `chrome://extensions` (Edge: `edge://extensions`), enable Developer mode, click "Load unpacked" and pick that folder. To update later, run the same command again and click "⟳ Reload extension" in the update notice — your data stays. (Prefer no terminal? Download `stardesk-<version>-chrome.zip` from [Releases](https://github.com/xzghua/stardesk/releases/latest) and unzip it instead.)

**Option 2 — build from source** (Node.js 20+ and pnpm):

```bash
git clone https://github.com/xzghua/stardesk.git
cd stardesk
pnpm install
pnpm build          # output: dist/chrome-mv3 · Edge: pnpm build:edge · zip: pnpm zip
```

**Option 3 — let any AI agent do it.** Paste this into any agent that can run commands (Claude Code, Codex CLI, Cursor, Gemini CLI, Windsurf, VS Code Copilot…):

<details>
<summary><b>📋 Show the prompt</b></summary>

```text
Please install and set up StarDesk (https://github.com/xzghua/stardesk — a browser extension for notes on starred repos, plus an MCP server).
Do everything automatically; only stop when I need to do something in the browser or give you information, and tell me exactly what to do.

1. Check that node (>= 20), pnpm and git are installed; install pnpm with `npm i -g pnpm` if missing, tell me how to install node / git if missing.
2. Use ~/stardesk as the source dir: `git clone https://github.com/xzghua/stardesk.git ~/stardesk` if it doesn't exist, otherwise `git -C ~/stardesk pull`.
3. Build the extension: `pnpm -C ~/stardesk install && pnpm -C ~/stardesk build`; make sure ~/stardesk/dist/chrome-mv3/manifest.json exists.
4. Tell me to: open chrome://extensions (Edge: edge://extensions) → enable Developer mode → "Load unpacked" → pick ~/stardesk/dist/chrome-mv3 (give the absolute path);
   then follow the setup wizard to create a notes repo and a token (I enter the token myself — never ask me to send it to you). Wait until I reply "done".
5. Ask me for the notes repo (like your-name/my-github-stars) and clone it to ~/my-github-stars (or pull if it exists), using my existing git login — no token needed.
6. Build the MCP server: `pnpm -C ~/stardesk/mcp install && pnpm -C ~/stardesk/mcp build`; make sure ~/stardesk/mcp/dist/index.js exists.
7. Register it in your own MCP config (the AI tool you are), keeping existing entries, with absolute paths (no ~ or $HOME):
   name stardesk; command node; args [<absolute path of ~/stardesk/mcp/dist/index.js>]; env STARS_DIR=<absolute path of ~/my-github-stars>.
   If unsure where your config lives, tell me your plan first. Tell me if you need to be restarted.
8. Once it works, call stardesk's list_categories, then organize my stars:
   loop search_stars(needs_note=true, limit=20) until none are left; for each repo call get_readme(max_chars=8000) and write a 1–2 sentence note
   (what it is, when to use it — no marketing), reuse existing categories where possible (use / for levels, at most two, e.g. Backend/Go), 1–3 short tags;
   call update_notes every 10 repos, without overwrite (never overwrite my own notes).
9. Finish with a summary: what was installed, how many repos were organized, new categories, and repos skipped for lack of info.
```

</details>

## 🛠 Development

```bash
pnpm dev        # browser with the extension, hot reload
pnpm test       # unit tests
pnpm compile    # type check
```

## 📄 License

[MIT](LICENSE)
