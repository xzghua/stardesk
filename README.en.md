<div align="center">

<img src="docs/images/logo.svg" width="96" alt="StarDesk" />

# StarDesk

**Your GitHub Stars, remembered — never forget why you starred a repo again**

Jot down a line the moment you star a repo, and see your note right on the repo page next time.<br/>
Works with **GitHub, Gitee, GitLab (incl. self-hosted) and Gitea / Forgejo / Codeberg**. Nested categories, tags, release alerts, fork management and 8 full-page layouts. Your data lives in **your own notes repo** (private recommended — or public, to share your curated list), and you choose where each platform's notes go.

[![version](https://img.shields.io/badge/version-0.4.0-7c3aed)](https://github.com/xzghua/stardesk/releases)
[![license](https://img.shields.io/badge/license-MIT-2563eb)](LICENSE)
[![Chrome](https://img.shields.io/badge/Chrome%20%2F%20Edge-MV3-0ea5e9)](#-install)
[![MCP](https://img.shields.io/badge/AI-MCP%20ready-10b981)](mcp/README.md)

[简体中文](README.md) · English

<img src="docs/images/workbench-dark.jpg" alt="StarDesk dashboard" />

</div>

> The UI is currently in Chinese. English UI is on the roadmap — contributions welcome!

## Why

You star hundreds of repos. A few weeks later: *what was this for, and why did I save it?* GitHub stars have no place for a note. StarDesk pops up a small box the moment you star, so you can write down what it is, why you saved it, and where it belongs.

## Features

### On GitHub

<table>
<tr>
<td width="50%"><img src="docs/images/popup.png" alt="Note popup on star" /></td>
<td width="50%"><img src="docs/images/repo-card.png" alt="Note card on repo page" /></td>
</tr>
<tr>
<td><b>⭐ Note popup when you star</b> — the native star still happens. Description prefilled from the repo; pick nested categories level by level; add tags.</td>
<td><b>📌 Note card on the repo page</b> — your category, tags, note and star date above "About", plus <code>v3.8.0 → v3.9.1</code> when a new release ships.</td>
</tr>
</table>

<img src="docs/images/stars-page.jpg" alt="Enhanced stars page" />

**📋 Enhanced stars page** (`github.com/you?tab=stars`): an overview of your whole collection on top, and your note under every repo, editable inline.

### Dashboard

- 🗂 **Nested categories, tags, languages** with a collapsible tree, multi-filter and sorting
- 👀 **Smart views**: needs a note · AI to review · new release · stale for a year · archived · renamed; save any filter as a smart view
- 📖 **README drawer**: read READMEs, edit notes, unstar / re-star without leaving the page
- 🔔 **Release alerts & health**: compares the version at star time with the latest release
- 🔀 **Rename detection**: notes follow repos that get renamed or transferred; old names stay searchable
- ⇣ **Import all past stars** (with real starred-at dates) · ⬇ **Export** to Markdown / JSON
- ⌨ **Keyboard first**: `/` search · `j` `k` move · `o` open · `e` edit · `s` star · `v` switch layout
- 🔍 Type `gs` + space in the address bar to search your stars
- 🌐 **Multi-platform**: notes on Gitee / GitLab / Gitea repo pages, star popups, history import, filter by platform
- ⑂ **Fork management**: see how far each of your forks is ahead of / behind upstream, grouped (own changes · behind · untouched · upstream archived); public forks use your main token, a separate token is only needed for private forks or one-click sync

### 🎨 8 full-page layouts × 7 color palettes × light/dark

<table>
<tr>
<td width="50%"><img src="docs/images/tiles-light.jpg" alt="Tiles" /><br/><b>🧩 Tiles</b> — the repo avatar is set into the card's corner</td>
<td width="50%"><img src="docs/images/inbox-dark.jpg" alt="Inbox" /><br/><b>📥 Inbox</b> — three panes: nav / list / detail</td>
</tr>
<tr>
<td><img src="docs/images/gallery-light.jpg" alt="Gallery" /><br/><b>🖼 Gallery</b> — masonry with repo preview images</td>
<td><img src="docs/images/workbench-dark.jpg" alt="Workbench" /><br/><b>🧰 Workbench</b> — sidebar + cards / table</td>
</tr>
</table>

Plus 🔘 **Notch** (a round avatar set into a concave card corner), 🔦 **Spotlight** (search-first), 🗂 **Board** (columns per category) and 🕰 **Timeline** (by star month). Each layout is a folder under [`src/themes`](src/themes/README.md) — add your own!

### 🤖 Let AI organize your stars — no token required

Through [MCP](mcp/README.md), Claude Code, Cursor and other local AI tools can search your stars, read READMEs, write descriptions, categorize and tag:

```bash
git clone git@github.com:<you>/my-github-stars.git ~/my-github-stars
claude mcp add stardesk -e STARS_DIR=$HOME/my-github-stars -- node <path>/mcp/dist/index.js
```

The AI only touches your local clone and pushes with your existing git credentials. AI-written notes are marked "to review" and never overwrite what you wrote.

## Where your data lives

```
my-github-stars/            ← your own GitHub repo (private recommended)
├── README.md               ← auto-generated index by category
└── repos/
    └── gofiber__fiber.json ← one JSON file per repo
```

Each platform can store its notes in any notes repo (e.g. GitHub + Gitee → a GitHub repo, company GitLab → a repo on that GitLab) or locally only. No third-party server — the extension only talks to the code hosts you configure; host permissions for Gitee / GitLab / Gitea are requested only when you add them. Local-first and offline-capable; every sync is a single commit; edits from multiple devices and the AI are merged by timestamp. Your token stays in your browser.

## Install

> Not in the stores yet — install from source (Node.js 20+, pnpm).

```bash
git clone https://github.com/xzghua/stardesk.git && cd stardesk
pnpm install && pnpm build      # Edge: pnpm build:edge
```

1. Open `chrome://extensions`, enable **Developer mode**
2. **Load unpacked** → select `dist/chrome-mv3`
3. The **setup wizard** opens: create a notes repo (private recommended) → create a fine-grained token → import your stars

Token permissions: *Repository access* → only your notes repo; *Contents*: Read and write; *Starring* (account): Read and write (optional, for importing / unstarring).

## Development

```bash
pnpm dev · pnpm test · pnpm compile · pnpm zip
```

See the [theme guide](src/themes/README.md) to build a new layout.

## License

[MIT](LICENSE)
