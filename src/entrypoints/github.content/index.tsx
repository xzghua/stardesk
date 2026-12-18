import { render } from 'preact';
import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { LiveState } from '@/core/insights';
import { send, type Push, type Taxonomy } from '@/core/messages';
import type { RepoRecord } from '@/core/model';
import { isForkPage, parseRepoPath } from '@/core/paths';
import { findAboutSection, findForkDescriptionField, findStarAnchor, readRepoId, readStarState } from '@/core/selectors';
import type { NoteValue } from '@/ui/NoteEditor';
import { ForkFields } from './ForkFields';
import { NoteCard } from './NoteCard';
import { NotePopup } from './NotePopup';
import { createShadowMount, type ShadowMount } from './shadow';
import { cleanupStarsPage, enhanceStarsPage, isStarsPage } from './StarsPage';

export default defineContentScript({
  matches: ['https://github.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    start(ctx);
  },
});

const POPUP_WIDTH = 400;

const state = {
  fullName: null as string | null,
  /** undefined = 加载中；null = 没有记录 */
  record: undefined as RepoRecord | null | undefined,
  live: null as LiveState | null,
  taxonomy: { categories: [], tags: [] } as Taxonomy,
  cardHidden: false,
  lastClick: null as { x: number; y: number; t: number } | null,
};

let card: ShadowMount | null = null;
let popup: { mount: ShadowMount; record: RepoRecord } | null = null;
let forkUi: { mount: ShadowMount; source: string; values: NoteValue } | null = null;
const hookedForms = new WeakSet<HTMLFormElement>();

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

function start(ctx: ContentScriptContext) {
  // 记录点击位置：列表页（Trending 等）找不到按钮时，弹窗出现在点击处附近
  document.addEventListener(
    'click',
    (e) => {
      state.lastClick = { x: e.clientX, y: e.clientY, t: Date.now() };
    },
    true,
  );

  const onPush = (msg: Push) => handlePush(msg);
  browser.runtime.onMessage.addListener(onPush);

  // GitHub 是 React / Turbo 单页应用：侧栏会被重新渲染（例如 Star 之后），站内跳转也不刷新页面
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true });
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  nav?.addEventListener('navigatesuccess', schedule);
  window.addEventListener('popstate', schedule);
  document.addEventListener('turbo:frame-load', schedule);

  ctx.onInvalidated(() => {
    observer.disconnect();
    nav?.removeEventListener('navigatesuccess', schedule);
    window.removeEventListener('popstate', schedule);
    document.removeEventListener('turbo:frame-load', schedule);
    browser.runtime.onMessage.removeListener(onPush);
    card?.host.remove();
    popup?.mount.host.remove();
    forkUi?.mount.host.remove();
    cleanupStarsPage();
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
  const forkPage = isForkPage(location.pathname);
  updateForkPage(forkPage?.fullName ?? null);

  if (isStarsPage()) void enhanceStarsPage(() => state.taxonomy, () => void refreshTaxonomy());
  else cleanupStarsPage();

  const fullName = forkPage ? null : (parseRepoPath(location.pathname)?.fullName ?? null);
  if (fullName !== state.fullName) {
    state.fullName = fullName;
    state.record = undefined;
    state.live = null;
    state.cardHidden = false;
    if (fullName) void loadRecord(fullName);
  }
  placeCard();
}

async function loadRecord(fullName: string) {
  try {
    const [rec, fromFork, live] = await Promise.all([
      send<RepoRecord | null>({ type: 'GET_RECORD', fullName, repoId: readRepoId() }),
      send<RepoRecord | null>({ type: 'PAGE_VIEW', fullName }),
      send<LiveState | null>({ type: 'GET_LIVE', fullName }),
    ]);
    if (state.fullName !== fullName) return;
    state.record = fromFork ?? rec;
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
  const { fullName, record } = state;
  const starState = readStarState();
  const show = fullName && record !== undefined && !state.cardHidden && (record || starState === true);
  if (!show) {
    card?.host.remove();
    return;
  }

  const about = findAboutSection();
  let floating = false;
  card ??= createShadowMount('data-gsn-card');
  if (about) {
    if (!card.host.isConnected || card.host.nextElementSibling !== about) {
      card.host.style.marginBottom = '20px';
      about.before(card.host);
    }
  } else if (starState !== null) {
    // 窄屏或侧栏缺失：浮动在右下角
    floating = true;
    if (card.host.parentElement !== document.body) document.body.append(card.host);
  } else {
    card.host.remove();
    return;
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
  const rec = await send<RepoRecord>({ type: 'SAVE_NOTE', fullName, ...v });
  applyRecord(rec);
  void refreshTaxonomy();
}

/** 收到新记录：更新卡片和弹窗 */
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

// ───────────────────────── Star 弹窗 ─────────────────────────

function handlePush(msg: Push) {
  if (msg.type === 'STARRED') {
    applyRecord(msg.record);
    showPopup(msg.record);
  } else if (msg.type === 'RECORD_UPDATED') {
    applyRecord(msg.record);
  }
}

function showPopup(record: RepoRecord) {
  closePopup();
  const mount = createShadowMount('data-gsn-popup');
  const s = mount.host.style;
  s.zIndex = '2147483000';
  const anchor = findStarAnchor(record.fullName);
  const click = state.lastClick && Date.now() - state.lastClick.t < 10_000 ? state.lastClick : null;
  const maxLeft = window.innerWidth - POPUP_WIDTH - 12;

  if (anchor) {
    const r = anchor.getBoundingClientRect();
    s.position = 'absolute';
    s.top = `${r.bottom + window.scrollY + 10}px`;
    s.left = `${Math.max(12, Math.min(r.right - POPUP_WIDTH, maxLeft)) + window.scrollX}px`;
  } else if (click) {
    s.position = 'absolute';
    s.top = `${click.y + window.scrollY + 14}px`;
    s.left = `${Math.max(12, Math.min(click.x - POPUP_WIDTH / 2, maxLeft)) + window.scrollX}px`;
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

// ───────────────────────── Fork 页面 ─────────────────────────

function updateForkPage(source: string | null) {
  if (!source) {
    forkUi?.mount.host.remove();
    forkUi = null;
    return;
  }
  const target = findForkDescriptionField();
  if (!target) return;
  if (forkUi && forkUi.source === source && forkUi.mount.host.isConnected) return;

  forkUi?.mount.host.remove();
  const mount = createShadowMount('data-gsn-fork');
  const ui = { mount, source, values: { note: '', category: '', tags: [] as string[] } };
  forkUi = ui;
  target.field.after(mount.host);

  if (!hookedForms.has(target.form)) {
    hookedForms.add(target.form);
    // 捕获阶段：先于 GitHub 的 React 处理函数拿到填写的内容
    target.form.addEventListener(
      'submit',
      () => {
        if (!forkUi) return;
        void send({ type: 'FORK_SUBMITTED', source: forkUi.source, ...forkUi.values });
      },
      true,
    );
  }

  void send<RepoRecord | null>({ type: 'GET_RECORD', fullName: source })
    .catch(() => null)
    .then((rec) => {
      if (forkUi !== ui) return;
      render(
        <ForkFields
          initial={{ note: rec?.note ?? '', category: rec?.category ?? '', tags: rec?.tags ?? [] }}
          taxonomy={state.taxonomy}
          onChange={(v) => {
            ui.values = v;
          }}
        />,
        mount.root,
      );
    });
}
