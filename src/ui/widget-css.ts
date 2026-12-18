/**
 * 注入 GitHub 页面（Shadow DOM 内）的样式 —— 风格 B（设计感）。
 *
 * - 背景、文字、边框用 GitHub Primer 变量，跟随用户的亮色 / 暗色主题
 *   （CSS 自定义属性会穿透 Shadow DOM 继承下来）
 * - 强调色用紫 → 蓝渐变；暗色下由宿主元素的 data-theme="dark" 切换
 * - 也被插件自带页面复用（设置页、列表页），那里由 pages.css 提供同名变量
 */
import { accentCss } from './accents';

export const widgetCss = accentCss() + String.raw`
:host {
  all: initial;
  display: block;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: var(--fgColor-default, #1f2328);
}
:host, .gsn-root {
  --gsn-surface: var(--bgColor-default, #ffffff);
  --gsn-muted: var(--fgColor-muted, #59636e);
  --gsn-border: var(--borderColor-default, #d1d9e0);
  --gsn-subtle: var(--bgColor-muted, #f6f8fa);
  --gsn-success: var(--fgColor-success, #1a7f37);
  --gsn-attention: var(--fgColor-attention, #9a6700);
  --gsn-danger: var(--fgColor-danger, #d1242f);
  --gsn-shadow: 0 18px 48px color-mix(in srgb, var(--gsn-accent) 18%, transparent), 0 2px 6px rgba(15, 23, 42, 0.08);
  --gsn-shadow-soft: 0 6px 20px color-mix(in srgb, var(--gsn-accent) 8%, transparent);
}
:host([data-theme='dark']), .gsn-root[data-theme='dark'] {
  --gsn-shadow: 0 18px 48px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.06);
  --gsn-shadow-soft: 0 6px 20px rgba(0, 0, 0, 0.35);
}
* { box-sizing: border-box; }
button { font-family: inherit; }

/* ───────── 小组件 ───────── */
.chip {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 12px; line-height: 22px; padding: 0 10px;
  border-radius: 999px; border: 1px solid var(--gsn-border);
  background: transparent; color: var(--gsn-muted);
  cursor: pointer; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis;
  transition: border-color .15s, background .15s, color .15s;
}
.chip:hover { border-color: var(--gsn-accent-border); color: var(--gsn-accent-fg); }
.chip.on { background: var(--gsn-accent-soft); border-color: var(--gsn-accent-border); color: var(--gsn-accent-fg); font-weight: 600; }
.chip.dashed { border-style: dashed; }
.chip.static { cursor: default; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }

.tag {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 12px; line-height: 20px; padding: 0 7px; border-radius: 6px;
  background: var(--gsn-subtle); color: var(--gsn-muted); border: 1px solid var(--gsn-border);
  white-space: nowrap;
}
.tag::before { content: '#'; opacity: .5; }
.tag .x { cursor: pointer; opacity: .55; margin-left: 2px; }
.tag .x:hover { opacity: 1; color: var(--gsn-danger); }

.badge {
  display: inline-flex; align-items: center; gap: 3px;
  font-size: 11px; font-weight: 600; line-height: 18px; padding: 0 7px; border-radius: 999px; white-space: nowrap;
}
.badge.ok { color: var(--gsn-success); background: color-mix(in srgb, var(--gsn-success) 13%, transparent); }
.badge.ai { color: var(--gsn-accent-fg); background: var(--gsn-accent-soft); }
.badge.warn { color: var(--gsn-attention); background: color-mix(in srgb, var(--gsn-attention) 13%, transparent); }
.badge.muted { color: var(--gsn-muted); background: var(--gsn-subtle); }
.update { color: var(--gsn-success); font-weight: 600; }

.avatar { width: 20px; height: 20px; border-radius: 50%; flex: none; background: var(--gsn-subtle); object-fit: cover; }
.avatar.lg { width: 36px; height: 36px; }
.lang-dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; flex: none; }
.muted { color: var(--gsn-muted); }
.small { font-size: 12px; }
kbd {
  font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 0 4px;
  border: 1px solid var(--gsn-border); border-bottom-width: 2px; border-radius: 4px; color: var(--gsn-muted);
}

.btn {
  font-size: 12px; font-weight: 500; line-height: 20px; padding: 4px 14px;
  border-radius: 8px; border: 1px solid var(--gsn-border);
  background: var(--gsn-subtle); color: var(--fgColor-default, #1f2328);
  cursor: pointer; white-space: nowrap; flex: none;
  transition: transform .1s, box-shadow .15s, opacity .15s;
}
.btn:hover { border-color: var(--gsn-accent-border); }
.btn:active { transform: translateY(1px); }
.btn.primary { background: var(--gsn-grad); color: var(--gsn-on-accent); border-color: transparent; box-shadow: 0 4px 14px color-mix(in srgb, var(--gsn-accent) 35%, transparent); }
.btn.primary:hover { box-shadow: 0 6px 18px color-mix(in srgb, var(--gsn-accent) 45%, transparent); }
.btn.ghost { background: transparent; border-color: transparent; color: var(--gsn-muted); }
.btn.ghost:hover { color: var(--gsn-accent-fg); background: var(--gsn-accent-soft); }
.btn:disabled { opacity: .55; cursor: default; box-shadow: none; }
.link {
  background: none; border: 0; padding: 0; cursor: pointer; font-size: 12px;
  color: var(--gsn-accent-fg);
}
.link:hover { text-decoration: underline; }

/* ───────── 编辑器 ───────── */
.field-label {
  display: flex; justify-content: space-between; align-items: baseline;
  font-size: 12px; font-weight: 600; color: var(--gsn-muted); margin: 12px 0 6px;
}
.field-label .hint { font-weight: 400; font-size: 11px; }
textarea.note, input.text {
  width: 100%; font: inherit; font-size: 14px; padding: 8px 10px;
  border-radius: 10px; border: 1px solid var(--gsn-border);
  background: var(--gsn-surface); color: var(--fgColor-default, #1f2328);
  transition: border-color .15s, box-shadow .15s;
}
textarea.note { min-height: 68px; resize: vertical; display: block; }
input.text { font-size: 13px; padding: 6px 10px; }
textarea.note:focus, input.text:focus, .tag-input:focus-within {
  outline: none; border-color: var(--gsn-accent); box-shadow: 0 0 0 3px var(--gsn-accent-soft);
}
.tag-input {
  display: flex; flex-wrap: wrap; gap: 4px; align-items: center;
  border: 1px solid var(--gsn-border); border-radius: 10px; padding: 5px 8px;
  background: var(--gsn-surface); transition: border-color .15s, box-shadow .15s;
}
.tag-input input {
  border: 0; outline: 0; background: transparent; font: inherit; font-size: 12px;
  color: var(--fgColor-default, #1f2328); flex: 1; min-width: 90px; padding: 2px;
}
.new-cat { margin-top: 6px; }
.cat-picker { display: flex; flex-direction: column; gap: 6px; }
.cat-level { display: flex; align-items: flex-start; gap: 6px; }
.cat-level .chips { flex: 1; }
.cat-crumb { font-size: 12px; color: var(--gsn-muted); line-height: 24px; white-space: nowrap; padding-left: 4px; border-left: 2px solid var(--gsn-accent-border); }
input.text.cat-input { width: 220px; padding: 2px 10px; font-size: 12px; border-radius: 999px; }
.cat-current { font-size: 12px; color: var(--gsn-muted); display: flex; gap: 8px; align-items: center; }
.cat-current b { color: var(--gsn-accent-fg); font-weight: 600; }
.editor-foot {
  display: flex; align-items: center; gap: 8px; margin-top: 14px; padding-top: 10px;
  border-top: 1px solid var(--gsn-border);
}
.editor-foot .meta {
  margin-right: auto; min-width: 0; font-size: 12px; color: var(--gsn-muted);
  display: flex; gap: 6px; align-items: center; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
.error { color: var(--gsn-danger); font-size: 12px; margin-top: 6px; }

/* ───────── Star 弹窗 ───────── */
.popup {
  position: relative; width: 400px; padding: 16px 18px 14px;
  border-radius: 16px; border: 1px solid var(--gsn-border);
  background: color-mix(in srgb, var(--gsn-surface) 92%, transparent);
  backdrop-filter: blur(16px) saturate(1.4); -webkit-backdrop-filter: blur(16px) saturate(1.4);
  box-shadow: var(--gsn-shadow);
  animation: gsn-pop .18s ease-out;
}
.popup::before {
  content: ''; position: absolute; inset: 0 0 auto 0; height: 3px; border-radius: 16px 16px 0 0; background: var(--gsn-grad);
}
@keyframes gsn-pop { from { opacity: 0; transform: translateY(-6px) scale(.98); } to { opacity: 1; transform: none; } }
.pp-head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; min-width: 0; }
.pp-head .name { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.close-x {
  margin-left: auto; border: 0; background: none; color: var(--gsn-muted);
  font-size: 20px; line-height: 1; cursor: pointer; padding: 0 2px; border-radius: 6px;
}
.close-x:hover { color: var(--fgColor-default, #1f2328); background: var(--gsn-subtle); }

/* ───────── 项目页笔记卡片 ───────── */
.card {
  position: relative; overflow: hidden;
  border: 1px solid var(--gsn-border); border-radius: 12px;
  padding: 12px 14px 12px 18px;
  background: var(--gsn-surface);
  box-shadow: var(--gsn-shadow-soft);
}
.card::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 4px; background: var(--gsn-grad); }
.card.muted-card { opacity: .7; }
.card.floating { position: fixed; right: 16px; bottom: 16px; width: 340px; z-index: 99; box-shadow: var(--gsn-shadow); }
.card-head { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 12px; font-weight: 600; color: var(--gsn-muted); }
.card-head .actions { margin-left: auto; display: flex; gap: 10px; align-items: center; }
.card-note { font-size: 14px; margin: 8px 0; white-space: pre-wrap; word-break: break-word; }
.card-empty { font-size: 13px; color: var(--gsn-attention); margin: 6px 0; }
.card-meta { font-size: 12px; color: var(--gsn-muted); display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
.ai-confirm {
  display: flex; align-items: center; gap: 8px; margin-top: 8px; padding: 6px 10px; border-radius: 8px;
  background: var(--gsn-accent-soft); font-size: 12px; color: var(--gsn-accent-fg);
}
.ai-confirm .link { margin-left: auto; font-weight: 600; }

/* ───────── stars 列表页 ───────── */
.caret { display: inline-block; transition: transform .18s; transform: rotate(-90deg); font-size: 11px; line-height: 1; }
.caret.open { transform: none; }
.caret.small { font-size: 9px; opacity: .7; }

/* 概况面板 */
.sov {
  position: relative; overflow: hidden;
  margin: 16px 0 12px; border-radius: 16px;
  border: 1px solid var(--gsn-border);
  background:
    radial-gradient(120% 140% at 0% 0%, var(--gsn-glow-1), transparent 55%),
    radial-gradient(90% 120% at 100% 0%, var(--gsn-glow-2), transparent 60%),
    var(--gsn-surface);
  box-shadow: var(--gsn-shadow-soft);
}
.sov::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 3px; background: var(--gsn-grad); }
.sov-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; padding: 14px 16px 10px; }
.sov-brand { display: flex; align-items: center; gap: 10px; min-width: 0; margin-right: auto; }
.sov-logo {
  width: 32px; height: 32px; border-radius: 10px; flex: none;
  display: grid; place-items: center; font-size: 16px;
  background: var(--gsn-grad); box-shadow: 0 4px 12px color-mix(in srgb, var(--gsn-accent) 30%, transparent);
}
.sov-titles { min-width: 0; }
.sov-title { font-weight: 700; font-size: 15px; line-height: 1.3; }
.sov-sub { font-size: 12px; color: var(--gsn-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sov-mini { display: flex; gap: 12px; font-size: 12px; color: var(--gsn-muted); }
.sov-mini b { color: var(--fgColor-default, #1f2328); font-weight: 700; }
.sov-search {
  position: relative; display: flex; align-items: center; flex: 0 1 260px; min-width: 180px; margin: 0;
}
.sov-search-ico { position: absolute; left: 10px; color: var(--gsn-muted); font-size: 14px; pointer-events: none; }
.sov-search input {
  width: 100%; font: inherit; font-size: 12px; line-height: 20px; padding: 4px 10px 4px 28px;
  border-radius: 999px; border: 1px solid var(--gsn-border);
  background: var(--gsn-surface); color: var(--fgColor-default, #1f2328);
  transition: border-color .15s, box-shadow .15s;
}
.sov-search input::placeholder { color: var(--gsn-muted); }
.sov-search input:focus { outline: none; border-color: var(--gsn-accent); box-shadow: 0 0 0 3px var(--gsn-accent-soft); }
.sov-toggle {
  width: 30px; height: 30px; flex: none; border-radius: 8px; cursor: pointer;
  border: 1px solid var(--gsn-border); background: var(--gsn-surface); color: var(--gsn-muted);
  display: grid; place-items: center;
}
.sov-toggle:hover { color: var(--gsn-accent-fg); border-color: var(--gsn-accent-border); background: var(--gsn-accent-soft); }
.sov-toggle .caret { font-size: 15px; }

.sov-body { padding: 2px 16px 12px; }
.sov-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(108px, 1fr)); gap: 8px; }
.sov-tile {
  position: relative; padding: 9px 12px 10px; border-radius: 12px; min-height: 62px;
  background: color-mix(in srgb, var(--gsn-subtle) 75%, transparent);
  border: 1px solid color-mix(in srgb, var(--gsn-border) 70%, transparent);
}
.sov-tile-label { font-size: 11px; color: var(--gsn-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sov-tile-num { font-size: 20px; font-weight: 700; line-height: 1.25; font-variant-numeric: tabular-nums; }
.sov-tile-sub { font-size: 11px; font-weight: 600; color: var(--gsn-muted); margin-left: 6px; }
.sov-tile.accent { background: var(--gsn-accent-soft); border-color: var(--gsn-accent-border); }
.sov-tile.accent .sov-tile-num { background: var(--gsn-grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
.sov-tile.warn .sov-tile-num { color: var(--gsn-attention); }
.sov-tile.ok .sov-tile-num { color: var(--gsn-success); }
.sov-tile.skeleton { background: linear-gradient(90deg, var(--gsn-subtle), var(--gsn-accent-soft), var(--gsn-subtle)); background-size: 200% 100%; animation: gsn-shimmer 1.4s linear infinite; }
@keyframes gsn-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
.sov-progress { height: 4px; border-radius: 99px; background: var(--gsn-border); margin-top: 5px; overflow: hidden; }
.sov-progress span { display: block; height: 100%; border-radius: inherit; background: var(--gsn-grad); }

.sov-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px 22px; margin-top: 14px; }
.sov-sec { min-width: 0; }
.sov-sec-title { font-size: 12px; font-weight: 600; margin-bottom: 8px; }
.sov-sec-title .muted { font-weight: 400; margin-left: 4px; }
.sov-bar { display: flex; gap: 2px; height: 10px; border-radius: 99px; overflow: hidden; margin-bottom: 10px; background: var(--gsn-subtle); }
.sov-bar span { flex-basis: 0; min-width: 4px; }
.sov-legend { gap: 6px; }
.sov-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
.sov-count { font-size: 11px; font-weight: 600; opacity: .7; margin-left: 2px; font-variant-numeric: tabular-nums; }
.chip.on .sov-count { opacity: .9; }
.sov-children {
  display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 8px;
  padding: 8px 10px; border-radius: 10px; background: color-mix(in srgb, var(--gsn-accent-soft) 60%, transparent);
}
.sov-child { display: contents; }
button.sov-tag { font-family: inherit; cursor: pointer; transition: border-color .15s, color .15s; }
button.sov-tag:hover { border-color: var(--gsn-accent-border); color: var(--gsn-accent-fg); }
.sov-empty {
  display: flex; flex-direction: column; align-items: flex-start; gap: 8px;
  padding: 14px 16px; border-radius: 12px; font-size: 13px; color: var(--gsn-muted);
  border: 1px dashed var(--gsn-accent-border); background: color-mix(in srgb, var(--gsn-accent-soft) 50%, transparent);
}
.sov-empty b { color: var(--gsn-accent-fg); }
.sov-empty-title { font-weight: 700; font-size: 14px; color: var(--fgColor-default, #1f2328); }

.sov-filter {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 10px 16px;
  border-top: 1px solid color-mix(in srgb, var(--gsn-border) 70%, transparent);
  background: color-mix(in srgb, var(--gsn-subtle) 55%, transparent);
}
.sov-filter-label { font-size: 12px; font-weight: 600; color: var(--gsn-muted); flex: none; }
.sov-filter .chips { flex: 1; min-width: 0; align-items: center; }
.sov-filter .chip { background: var(--gsn-surface); }
.sov-filter .chip.on { background: var(--gsn-accent-soft); }
.sov-filter .chip.sub { border-style: dashed; }
.sov-sep { width: 1px; height: 16px; background: var(--gsn-border); margin: 0 2px; }
.sov-visible { font-size: 12px; color: var(--gsn-muted); display: flex; gap: 8px; align-items: center; flex: none; }

/* 每个仓库下的笔记块 */
.srow {
  position: relative; margin: 8px 0 4px; padding: 7px 12px 8px 14px; border-radius: 10px; font-size: 13px;
  background: color-mix(in srgb, var(--gsn-accent-soft) 50%, transparent);
  border: 1px solid color-mix(in srgb, var(--gsn-accent-border) 40%, transparent);
  overflow: hidden;
}
.srow::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 3px; background: var(--gsn-grad); }
.srow.no-note::before { opacity: .45; }
.srow-head { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 6px; }
.srow-cat { font-weight: 600; max-width: 260px; }
.srow .chip { line-height: 20px; padding: 0 9px; }
.srow .chip.static:not(.on) { background: var(--gsn-surface); }
.srow-meta {
  margin-left: auto; display: inline-flex; align-items: center; gap: 4px 6px; flex-wrap: wrap; justify-content: flex-end;
  font-size: 12px; color: var(--gsn-muted); white-space: nowrap;
}
.srow-act { font-weight: 600; margin-left: 6px; }
.srow-note { margin-top: 5px; white-space: pre-wrap; word-break: break-word; line-height: 1.5; color: var(--fgColor-default, #1f2328); }
.srow-note.empty { color: var(--gsn-attention); font-size: 12px; }
.srow.empty {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 5px 12px;
  background: transparent; border-style: dashed; border-color: var(--gsn-border);
}
.srow.empty::before { display: none; }
.srow.empty:hover { border-color: var(--gsn-accent-border); background: color-mix(in srgb, var(--gsn-accent-soft) 35%, transparent); }
.srow-cta { font-size: 12px; font-weight: 600; color: var(--gsn-muted); }
.srow.empty .srow-act { margin-left: auto; }
.srow.editing { padding: 10px 14px 12px 16px; background: var(--gsn-surface); border-color: var(--gsn-accent-border); box-shadow: var(--gsn-shadow-soft); }
.srow-edit-head { font-size: 12px; font-weight: 600; color: var(--gsn-muted); margin-bottom: 8px; }

/* ───────── Fork 页面 ───────── */
.fork-box {
  border: 1px dashed var(--gsn-accent-border); border-radius: 12px; padding: 4px 14px 14px; margin: 16px 0;
  background: color-mix(in srgb, var(--gsn-accent-soft) 40%, transparent);
}
`;
