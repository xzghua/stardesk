/** 笔记仓库里每个 JSON 文件的结构版本。改动结构时 +1 并写迁移。 */
export const SCHEMA_VERSION = 1;

export const DEFAULT_STORE_REPO = 'my-github-stars';

export type RepoStatus = 'starred' | 'unstarred' | 'forked';

export type NoteAuthor = 'user' | 'agent';

/** 代码托管平台类型 */
export type PlatformKind = 'github' | 'gitee' | 'gitlab' | 'gitea';

/**
 * 平台 ID（记录属于哪个平台账号）。
 * - 'github'：github.com（默认，兼容旧数据）
 * - 'gitee'：gitee.com
 * - 'gitlab' / 'gitlab@git.company.com'：gitlab.com / 自建 GitLab
 * - 'gitea@codeberg.org'：Gitea / Forgejo 实例
 */
export const DEFAULT_PLATFORM = 'github';

export interface RepoAction {
  type: 'star' | 'unstar' | 'fork' | 'rename';
  /** ISO 时间 */
  at: string;
  forkFullName?: string;
  /** rename：改名前后的 owner/repo */
  from?: string;
  to?: string;
}

export interface RepoVersion {
  /** 最新 release 的 tag，没有 release 时为 null */
  tag: string | null;
  /** 没有 release 时记录默认分支的 commit sha */
  sha: string | null;
}

/** 第一次 Star / Fork 时的仓库快照，之后不再覆盖（用于对比"当时的版本"） */
export interface RepoSnapshot {
  capturedAt: string;
  /** star：Star 时采集；import：批量导入历史 Star 时补采（版本是导入时的） */
  source?: 'star' | 'import';
  description: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  license: string | null;
  defaultBranch: string;
  archived: boolean;
  version: RepoVersion;
}

/** 笔记仓库 repos/{owner}__{repo}.json 的内容 */
export interface RepoRecord {
  schema: number;
  /** 属于哪个平台（平台 ID，见 DEFAULT_PLATFORM）；旧数据没有这个字段，视为 github */
  platform: string;
  /** GitHub 仓库数字 ID，改名后不变；元数据采集完成前为 null */
  repoId: number | null;
  fullName: string;
  status: RepoStatus;
  note: string;
  /** 用 / 表示层级，如 "AI/评测数据集"；空字符串表示未分类 */
  category: string;
  /** 标签，去重排序 */
  tags: string[];
  /** 描述由谁写的：user 本人；agent 由 AI（MCP）整理，界面上会提示待确认 */
  noteBy: NoteAuthor;
  actions: RepoAction[];
  forkFullName: string | null;
  /** Star 之后仓库改过的名字（旧 → 新，按时间顺序），用于识别改名和兼容旧链接 */
  formerNames: string[];
  snapshot: RepoSnapshot | null;
  createdAt: string;
  updatedAt: string;
}

/** 本地 IndexedDB 中的行：在 RepoRecord 基础上加索引字段 */
export interface LocalRecord extends RepoRecord {
  key: string;
  forkKey?: string;
}

export interface Settings {
  token: string;
  /** 笔记仓库 owner（用户名或组织名） */
  storeOwner: string;
  /** 笔记仓库名 */
  storeRepo: string;
}

/**
 * 本地主键。GitHub 的记录保持旧格式（owner/repo 小写），其他平台加平台前缀，
 * 这样旧数据不需要迁移。
 */
export const recordKey = (fullName: string, platform: string = DEFAULT_PLATFORM): string =>
  platform === DEFAULT_PLATFORM ? fullName.toLowerCase() : `${platform.toLowerCase()}:${fullName.toLowerCase()}`;

/**
 * 仓库最新状态（仅本地缓存，不同步到笔记仓库）：用于新版本提醒和健康度。
 * 由后台定期刷新。
 */
export interface RepoLive {
  key: string;
  checkedAt: string;
  latestTag: string | null;
  pushedAt: string | null;
  archived: boolean;
  stars: number;
  description: string | null;
  language: string | null;
  topics: string[];
}

export const UNCATEGORIZED = '未分类';

/** 带平台前缀的名字（GitHub 不带）："vercel/next.js"、"gitee:dromara/hutool"。供 MCP / 导出 / 搜索使用 */
export const qualifiedName = (rec: { fullName: string; platform?: string }): string =>
  !rec.platform || rec.platform === DEFAULT_PLATFORM ? rec.fullName : `${rec.platform}:${rec.fullName}`;

/** qualifiedName 的逆运算 */
export function parseQualifiedName(s: string): { platform: string; fullName: string } {
  const t = s.trim();
  const i = t.indexOf(':');
  if (i > 0 && !t.slice(0, i).includes('/')) return { platform: t.slice(0, i).toLowerCase(), fullName: t.slice(i + 1) };
  return { platform: DEFAULT_PLATFORM, fullName: t };
}

const DEFAULT_WEB: Record<string, string> = {
  github: 'https://github.com',
  gitee: 'https://gitee.com',
  gitlab: 'https://gitlab.com',
};

/** 平台 ID → 网页地址：'github' → https://github.com；'gitlab@git.company.com' → https://git.company.com */
export function platformWeb(platform: string = DEFAULT_PLATFORM): string {
  const at = platform.indexOf('@');
  if (at > 0) return `https://${platform.slice(at + 1)}`;
  return DEFAULT_WEB[platform] ?? DEFAULT_WEB.github!;
}

/** 平台 ID → 类型：'gitlab@git.company.com' → 'gitlab' */
export const platformKind = (platform: string = DEFAULT_PLATFORM): PlatformKind =>
  (platform.split('@')[0] as PlatformKind) || 'github';

/** 仓库网页地址 */
export const repoUrl = (rec: { fullName: string; platform?: string }): string => `${platformWeb(rec.platform)}/${rec.fullName}`;

const KIND_LABEL: Record<PlatformKind, string> = { github: 'GitHub', gitee: 'Gitee', gitlab: 'GitLab', gitea: 'Gitea' };

/** 平台显示名：'gitee' → Gitee；'gitlab@git.company.com' → GitLab · git.company.com；'gitea@codeberg.org' → Codeberg */
export function platformLabel(platform: string = DEFAULT_PLATFORM): string {
  const kind = platformKind(platform);
  const at = platform.indexOf('@');
  if (at < 0) return KIND_LABEL[kind] ?? platform;
  const host = platform.slice(at + 1);
  if (host === 'codeberg.org') return 'Codeberg';
  if (host === 'gitea.com') return 'Gitea';
  return `${KIND_LABEL[kind] ?? kind} · ${host}`;
}

/** 管理页里一条记录的 ID（选中 / 打开详情用）：GitHub 是 owner/repo，其他平台带前缀 */
export const rowId = qualifiedName;

/** 版本发布页 */
export function releasesUrl(rec: { fullName: string; platform?: string }): string {
  const base = repoUrl(rec);
  return platformKind(rec.platform) === 'gitlab' ? `${base}/-/releases` : `${base}/releases`;
}

/** owner / name（GitLab 多级组：owner = group/sub，name = 最后一段） */
export function splitName(fullName: string): [owner: string, name: string] {
  const i = fullName.lastIndexOf('/');
  return [fullName.slice(0, i), fullName.slice(i + 1)];
}
