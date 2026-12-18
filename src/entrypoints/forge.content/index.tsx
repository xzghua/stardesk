/**
 * Gitee / GitLab / Gitea 项目页：显示「我的笔记」卡片，Star 后弹出填写框。
 *
 * 不写在 manifest 里：用户在设置页添加平台并授权网址后，由后台用 scripting.registerContentScripts 注册
 * （自建 GitLab 的域名事先不知道）。
 *
 * Star 识别：这些平台的 Star 请求格式各不相同，这里看页面上的按钮状态——
 * Gitee / Gitea 都是服务器确认后才更新按钮，GitLab 的按钮在接口返回后才切换图标。
 * 只有「刚点过按钮」后的状态变化才算用户操作，避免页面初始化时误判。
 */
import { render } from 'preact';
import { browser } from 'wxt/browser';
import type { LiveState } from '@/core/insights';
import { PAGE_ADAPTERS, type PageAdapter } from '@/core/forge-selectors';
import { send, type ForgeHello, type Taxonomy } from '@/core/messages';
import type { RepoRecord } from '@/core/model';
import type { NoteValue } from '@/ui/NoteEditor';
import { NoteCard } from '../github.content/NoteCard';
import { NotePopup } from '../github.content/NotePopup';
import { createShadowMount, type ShadowMount } from '../github.content/shadow';

export default defineContentScript({
  // 运行时注册，匹配的网址由后台决定
  registration: 'runtime',
  matches: [],
  runAt: 'document_idle',
  main(ctx) {
    void start(ctx.onInvalidated.bind(ctx));
  },
});

const POPUP_WIDTH = 400;
/** 点击按钮后多久内的状态变化算用户操作 */
const CLICK_WINDOW_MS = 15_000;

const state = {
  hello: null as ForgeHello | null,
  adapter: null as PageAdapter | null,
  fullName: null as string | null,
  record: undefined as RepoRecord | null | undefined,
  live: null as LiveState | null,
  taxonomy: { categories: [], tags: [] } as Taxonomy,
  cardHidden: false,
  /** 上次看到的 Star 状态（同一个仓库页内） */
  star: null as boolean | null,
  lastStarClick: 0,
  lastClick: null as { x: number; y: number } | null,
};

let card: ShadowMount | null = null;
let popup: { mount: ShadowMount; record: RepoRecord } | null = null;

async function start(onInvalidated: (cb: () => void) => void) {
  const hello = await send<ForgeHello | null>({ type: 'FORGE_HELLO' }).catch(() => null);
  if (!hello) return;
  state.hello = hello;
  state.adapter = PAGE_ADAPTERS[hello.kind];

  document.addEventListener(
    'click',
    (e) => {
      state.lastClick = { x: e.clientX, y: e.clientY };
      const btn = state.adapter?.starButton();
      const t = e.target as Node | null;
      // 点在 Star 按钮（或它所在的表单 / 按钮组）上
      if (btn && t && (btn.contains(t) || btn.closest('form, .star-container, .btn-group')?.contains(t))) state.lastStarClick = Date.now();
    },
    true,
  );

  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'action', 'data-testid'] });
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  nav?.addEventListener('navigatesuccess', schedule);
  window.addEventListener('popstate', schedule);

  onInvalidated(() => {
    observer.disconnect();
    nav?.removeEventListener('navigatesuccess', schedule);
    window.removeEventListener('popstate', schedule);
    card?.host.remove();
    popup?.mount.host.remove();
  });

  void refreshTaxonomy();
  update();
}

let timer: ReturnType<typeof setTimeout> | undefined;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(update, 150);
}

function update() {
  const adapter = state.adapter;
  if (!adapter) return;
  const fullName = adapter.repoFullName();
  if (fullName !== state.fullName) {
    state.fullName = fullName;
    state.record = undefined;
    state.live = null;
    state.cardHidden = false;
    state.star = adapter.starState();
    if (fullName) void loadRecord(fullName);
  } else if (fullName) {
    checkStar(fullName, adapter.starState());
  }
  placeCard();
}

function checkStar(fullName: string, now: boolean | null) {
  const prev = state.star;
  if (now === null || now === prev) return;
  state.star = now;
  // 没有点过按钮的变化（例如页面局部刷新时按钮先渲染出来）不处理
  if (prev === null || Date.now() - state.lastStarClick > CLICK_WINDOW_MS) return;
  void send<RepoRecord | null>({ type: 'PAGE_STAR', platform: state.hello!.platform, fullName, starred: now })
    .then((rec) => {
      if (!rec) return;
      applyRecord(rec);
      if (now) showPopup(rec);
    })
    .catch((e) => console.warn('[gsn] 记录 Star 失败', e));
}

async function loadRecord(fullName: string) {
  const platform = state.hello!.platform;
  try {
    const [rec, live] = await Promise.all([
      send<RepoRecord | null>({ type: 'GET_RECORD', fullName, platform }),
      send<LiveState | null>({ type: 'GET_LIVE', fullName, platform }),
    ]);
    if (state.fullName !== fullName) return;
    state.record = rec;
    state.live = live;
  } catch (e) {
    console.warn('[gsn] 读取记录失败', e);
    if (state.fullName === fullName) state.record = null;
  }
  placeCard();
}

async function refreshTaxonomy() {
  state.taxonomy = await send<Taxonomy>({ type: 'LIST_TAXONOMY' }).catch(() => state.taxonomy);
}

// ───────────────────────── 笔记卡片 ─────────────────────────

function placeCard() {
  const { fullName, record, adapter } = state;
  if (!adapter) return;
  const starState = adapter.starState();
  const show = fullName && record !== undefined && !state.cardHidden && (record || starState === true);
  if (!show) {
    card?.host.remove();
    return;
  }

  const container = adapter.cardContainer();
  let floating = false;
  card ??= createShadowMount('data-gsn-card');
  if (container) {
    if (card.host.parentElement !== container || container.firstElementChild !== card.host) {
      card.host.style.margin = '0 0 16px';
      container.prepend(card.host);
    }
  } else {
    floating = true;
    if (card.host.parentElement !== document.body) document.body.append(card.host);
  }

  render(
    <NoteCard
      pageFullName={fullName}
      record={record}
      live={state.live}
      floating={floating}
      taxonomy={state.taxonomy}
      onSave={(v) => saveNote(record?.fullName ?? fullName, v)}
      onHide={() => {
        state.cardHidden = true;
        placeCard();
      }}
    />,
    card.root,
  );
}

async function saveNote(fullName: string, v: NoteValue) {
  const rec = await send<RepoRecord>({ type: 'SAVE_NOTE', fullName, platform: state.hello!.platform, ...v });
  applyRecord(rec);
  void refreshTaxonomy();
}

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

function applyRecord(rec: RepoRecord) {
  if (same(rec.fullName, state.fullName) || same(rec.forkFullName, state.fullName)) {
    state.record = rec;
    placeCard();
  }
  if (popup && same(popup.record.fullName, rec.fullName)) {
    popup.record = rec;
    renderPopup();
  }
}

// 后台采集完元数据后推送的更新
browser.runtime.onMessage.addListener((msg: { type?: string; record?: RepoRecord }) => {
  if (msg?.type === 'RECORD_UPDATED' && msg.record && msg.record.platform === state.hello?.platform) applyRecord(msg.record);
});

// ───────────────────────── Star 弹窗 ─────────────────────────

function showPopup(record: RepoRecord) {
  closePopup();
  const mount = createShadowMount('data-gsn-popup');
  const s = mount.host.style;
  s.zIndex = '2147483000';
  const anchor = state.adapter?.starButton();
  const maxLeft = window.innerWidth - POPUP_WIDTH - 12;
  const r = anchor?.getBoundingClientRect();
  if (r && r.width > 0) {
    s.position = 'absolute';
    s.top = `${r.bottom + window.scrollY + 10}px`;
    s.left = `${Math.max(12, Math.min(r.right - POPUP_WIDTH, maxLeft)) + window.scrollX}px`;
  } else if (state.lastClick) {
    s.position = 'absolute';
    s.top = `${state.lastClick.y + window.scrollY + 14}px`;
    s.left = `${Math.max(12, Math.min(state.lastClick.x - POPUP_WIDTH / 2, maxLeft)) + window.scrollX}px`;
  } else {
    s.position = 'fixed';
    s.top = '72px';
    s.right = '24px';
  }
  document.body.append(mount.host);
  popup = { mount, record };
  void refreshTaxonomy().then(renderPopup);
  renderPopup();
}

function renderPopup() {
  if (!popup) return;
  const fullName = popup.record.fullName;
  render(
    <NotePopup
      record={popup.record}
      taxonomy={state.taxonomy}
      onSave={async (v) => {
        await saveNote(fullName, v);
        closePopup();
      }}
      onClose={closePopup}
    />,
    popup.mount.root,
  );
}

function closePopup() {
  if (!popup) return;
  render(null, popup.mount.root);
  popup.mount.host.remove();
  popup = null;
}
