/**
 * Gitee / GitLab / Gitea 项目页的选择器（2026-12 实测：gitee.com、gitlab.com、gitea.com）。
 * 平台改版时只需要改这里。
 */
import type { PlatformKind } from './model';

export interface PageAdapter {
  /** 当前页面是哪个仓库；不是仓库页返回 null */
  repoFullName(): string | null;
  /** Star 状态：true 已 Star，false 未 Star，null 页面上没有按钮（未登录等） */
  starState(): boolean | null;
  /** Star 按钮（弹窗定位用） */
  starButton(): HTMLElement | null;
  /** 笔记卡片放在这个元素的最前面；没有返回 null（改为浮动） */
  cardContainer(): HTMLElement | null;
}

const isVisible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** Gitee：Rails 页面，Star 成功后服务器响应才会给 .star-container 加上 stared 类 */
const gitee: PageAdapter = {
  repoFullName() {
    // <meta name="go-import" content="gitee.com/owner/repo git https://gitee.com/owner/repo.git">
    const c = document.querySelector('meta[name="go-import"]')?.getAttribute('content');
    const m = c?.match(/^[^/\s]+\/([^/\s]+\/[^/\s]+)\s/);
    return m?.[1] ?? null;
  },
  starState() {
    const c = document.querySelector('.star-container');
    if (!c || c.querySelector('a[href="/login"]')) return null;
    return c.classList.contains('stared');
  },
  starButton: () => document.querySelector<HTMLElement>('.star-container .ui.button.star, .star-container .ui.button'),
  cardContainer: () => document.querySelector<HTMLElement>('.project__right-side'),
};

/** GitLab：body 上有项目信息；Star 按钮里的图标 star（实心）/ star-o（空心）表示状态 */
const gitlab: PageAdapter = {
  repoFullName() {
    const b = document.body;
    if (!b.dataset.page?.startsWith('projects:')) return null;
    return b.dataset.projectFullPath || null;
  },
  starState() {
    const btn = document.querySelector('[data-testid="star-button"]');
    if (!btn || btn.tagName === 'A') return null; // 未登录时是指向登录页的链接
    if (btn.querySelector('[data-testid="star-icon"]')) return true;
    if (btn.querySelector('[data-testid="star-o-icon"]')) return false;
    return null;
  },
  starButton: () => document.querySelector<HTMLElement>('[data-testid="star-button"]'),
  cardContainer: () => document.querySelector<HTMLElement>('[data-testid="project-page-sidebar"]'),
};

/** Gitea / Forgejo：Star 是一个表单，action 为 …/action/star 或 …/action/unstar（htmx 局部刷新） */
const STAR_SEL = (a: 'star' | 'unstar') =>
  `.repo-header form[action$="/action/${a}"], .repo-header [hx-post$="/action/${a}"], .repo-header [data-url$="/action/${a}"]`;

const gitea: PageAdapter = {
  repoFullName() {
    if (!document.querySelector('.repo-header')) return null;
    const og = document.querySelector('meta[property="og:url"]')?.getAttribute('content');
    let path = location.pathname;
    try {
      if (og) path = new URL(og).pathname;
    } catch {
      /* 用 location */
    }
    const [owner, repo] = path.split('/').filter(Boolean);
    return owner && repo ? `${owner}/${repo}` : null;
  },
  starState() {
    if (document.querySelector(STAR_SEL('unstar'))) return true;
    if (document.querySelector(STAR_SEL('star'))) return false;
    return null;
  },
  starButton() {
    const f = document.querySelector(`${STAR_SEL('unstar')}, ${STAR_SEL('star')}`);
    const b = f?.matches('button') ? f : f?.querySelector('button');
    return (b as HTMLElement | null) ?? null;
  },
  cardContainer() {
    const el = document.querySelector<HTMLElement>('.repo-home-sidebar-top, .repo-grid-filelist-sidebar');
    return el && isVisible(el) ? el : null;
  },
};

export const PAGE_ADAPTERS: Record<Exclude<PlatformKind, 'github'>, PageAdapter> = { gitee, gitlab, gitea };
