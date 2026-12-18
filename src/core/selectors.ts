/**
 * GitHub 页面选择器（2026-12 实测）。GitHub 改版时只需要改这里。
 * 优先级：data-testid > aria-label > 类名片段 > 文本。
 */
export const SEL = {
  starButton: 'button[data-testid="star-button"]',
  forkButton: 'a[data-testid="fork-button"]',
  headerActions: '[data-testid="repo-header-actions"]',
  /** 类名是 CSS Module 哈希，如 SidebarSection-module_TOhNLG_sidebarSection */
  sidebarSection: '[class*="sidebarSection"]',
  userLogin: 'meta[name="user-login"]',
  /** 仓库数字 ID（改名后不变），用于识别改名 */
  repoId: 'meta[name="octolytics-dimension-repository_id"]',
} as const;

const isVisible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** 仓库页 Star 按钮的状态：true 已 Star，false 未 Star，null 页面上没有按钮 */
export function readStarState(): boolean | null {
  const btn = document.querySelector(SEL.starButton);
  const label = btn?.getAttribute('aria-label');
  if (!label) return null;
  return label.startsWith('Unstar');
}

/** 可见的 About 区块（页面上还有一份窄屏用的隐藏副本，要排除） */
export function findAboutSection(): HTMLElement | null {
  for (const sec of document.querySelectorAll<HTMLElement>(SEL.sidebarSection)) {
    const h = sec.querySelector('h2');
    if (h?.textContent?.trim() === 'About' && isVisible(sec)) return sec;
  }
  for (const h of document.querySelectorAll('h2')) {
    if (h.textContent?.trim() === 'About' && isVisible(h)) return h.parentElement;
  }
  return null;
}

/** 弹窗锚点：仓库页的 Star 按钮，或列表页（Trending 等）里该仓库的 star 表单按钮 */
export function findStarAnchor(fullName: string): HTMLElement | null {
  const btn = document.querySelector<HTMLElement>(SEL.starButton);
  if (btn && btn.getAttribute('aria-label')?.endsWith(fullName) && isVisible(btn)) return btn;
  for (const action of ['unstar', 'star']) {
    const form = document.querySelector(`form[action="/${fullName}/${action}" i]`);
    const b = form?.querySelector<HTMLElement>('button');
    if (b && isVisible(b)) return b;
  }
  return null;
}

/** Fork 页面的 Description 输入框所在的表单项容器 */
export function findForkDescriptionField(): { form: HTMLFormElement; field: HTMLElement } | null {
  for (const label of document.querySelectorAll('label')) {
    if (!label.textContent?.trim().startsWith('Description')) continue;
    const form = label.closest('form');
    if (!form) continue;
    const input = label.htmlFor ? document.getElementById(label.htmlFor) : null;
    const field =
      input?.closest<HTMLElement>('[class*="FormControl"]') ?? input?.parentElement ?? label.parentElement;
    if (field) return { form, field };
  }
  return null;
}

export function readRepoId(): number | undefined {
  const v = Number(document.querySelector(SEL.repoId)?.getAttribute('content'));
  return Number.isFinite(v) && v > 0 ? v : undefined;
}
