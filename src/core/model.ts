/** 私密仓库里每个 JSON 文件的结构版本。改动结构时 +1 并写迁移。 */
export const SCHEMA_VERSION = 1;

export const DEFAULT_STORE_REPO = 'my-github-stars';

export type RepoStatus = 'starred' | 'unstarred' | 'forked';

export type NoteAuthor = 'user' | 'agent';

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

/** 私密仓库 repos/{owner}__{repo}.json 的内容 */
export interface RepoRecord {
  schema: number;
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
  /** 私密仓库 owner（用户名或组织名） */
  storeOwner: string;
  /** 私密仓库名 */
  storeRepo: string;
}

export const recordKey = (fullName: string): string => fullName.toLowerCase();

/**
 * 仓库最新状态（仅本地缓存，不同步到私密仓库）：用于新版本提醒和健康度。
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
