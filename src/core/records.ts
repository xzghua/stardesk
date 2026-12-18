/**
 * 记录的状态变更与合并。全部是纯函数：输入旧记录，返回新记录。
 * 浏览器插件和 MCP 服务共用这一份逻辑。
 */
import {
  DEFAULT_PLATFORM,
  SCHEMA_VERSION,
  type NoteAuthor,
  type RepoAction,
  type RepoRecord,
  type RepoSnapshot,
} from './model';

export function newRecord(fullName: string, now: string, platform: string = DEFAULT_PLATFORM): RepoRecord {
  return {
    schema: SCHEMA_VERSION,
    platform,
    repoId: null,
    fullName,
    status: 'starred',
    note: '',
    category: '',
    tags: [],
    noteBy: 'user',
    actions: [],
    forkFullName: null,
    formerNames: [],
    snapshot: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 仓库改名（或转移到别的 owner）：fullName 换成新名字，旧名字记入 formerNames。
 * 只有大小写变化不算改名。
 */
export function applyRename(rec: RepoRecord, newFullName: string, now: string): RepoRecord {
  if (rec.fullName === newFullName) return rec;
  if (rec.fullName.toLowerCase() === newFullName.toLowerCase()) return { ...rec, fullName: newFullName, updatedAt: now };
  const formerNames = [...rec.formerNames.filter((n) => n.toLowerCase() !== newFullName.toLowerCase()), rec.fullName];
  return {
    ...rec,
    fullName: newFullName,
    formerNames: [...new Set(formerNames)],
    actions: [...rec.actions, { type: 'rename', at: now, from: rec.fullName, to: newFullName }],
    updatedAt: now,
  };
}

export function applyStar(rec: RepoRecord | undefined, fullName: string, now: string, platform: string = DEFAULT_PLATFORM): RepoRecord {
  const base = rec ?? newRecord(fullName, now, platform);
  return {
    ...base,
    status: 'starred',
    actions: [...base.actions, { type: 'star', at: now }],
    updatedAt: now,
  };
}

export function applyUnstar(rec: RepoRecord, now: string): RepoRecord {
  return {
    ...rec,
    status: rec.forkFullName ? 'forked' : 'unstarred',
    actions: [...rec.actions, { type: 'unstar', at: now }],
    updatedAt: now,
  };
}

export interface NotePatch {
  note?: string;
  category?: string;
  tags?: string[];
}

/**
 * 修改描述 / 分类 / 标签（只改传入的字段）。
 * 没有记录时（例如以前 Star 过、现在补写）新建一条 starred 记录。
 */
export function applyNote(
  rec: RepoRecord | undefined,
  fullName: string,
  patch: NotePatch,
  now: string,
  by: NoteAuthor = 'user',
  platform: string = DEFAULT_PLATFORM,
): RepoRecord {
  const base = rec ?? newRecord(fullName, now, platform);
  const next: RepoRecord = { ...base, updatedAt: now };
  if (patch.note !== undefined) {
    next.note = patch.note.trim();
    next.noteBy = by;
  } else if (by === 'user' && (patch.category !== undefined || patch.tags !== undefined)) {
    // 用户手动确认过分类/标签，也视为认可了 AI 写的描述
    next.noteBy = 'user';
  }
  if (patch.category !== undefined) next.category = normalizeCategory(patch.category);
  if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
  return next;
}

export function applyFork(
  rec: RepoRecord | undefined,
  fullName: string,
  forkFullName: string,
  patch: NotePatch,
  now: string,
  platform: string = DEFAULT_PLATFORM,
): RepoRecord {
  const base = rec ?? { ...newRecord(fullName, now, platform), status: 'forked' as const };
  const withNote = applyNote(
    base,
    fullName,
    {
      note: patch.note?.trim() || undefined,
      category: normalizeCategory(patch.category ?? '') || undefined,
      tags: patch.tags?.length ? [...base.tags, ...patch.tags] : undefined,
    },
    now,
  );
  return {
    ...withNote,
    status: base.status === 'starred' ? 'starred' : 'forked',
    forkFullName,
    actions: [...base.actions, { type: 'fork', at: now, forkFullName }],
  };
}

/** 写入元数据。snapshot 只在为空时写入，保留"第一次 Star 时"的版本。 */
export function applySnapshot(
  rec: RepoRecord,
  meta: { repoId: number; fullName: string; snapshot: RepoSnapshot },
  now: string,
): RepoRecord {
  return {
    ...rec,
    repoId: meta.repoId,
    fullName: meta.fullName,
    snapshot: rec.snapshot ?? meta.snapshot,
    updatedAt: now,
  };
}

/**
 * 从 GET /user/starred 导入一条历史 Star。
 * - 已有记录：只补 repoId / snapshot / 缺失的 star 时间，不动笔记
 * - 没有记录：新建，star 时间用 GitHub 返回的 starred_at
 * 返回 null 表示无需改动。
 */
export function applyImportedStar(
  rec: RepoRecord | undefined,
  starredAt: string,
  meta: { repoId: number; fullName: string; snapshot: RepoSnapshot },
  now: string,
  platform: string = DEFAULT_PLATFORM,
): RepoRecord | null {
  if (!rec) {
    return {
      ...newRecord(meta.fullName, now, platform),
      repoId: meta.repoId,
      actions: [{ type: 'star', at: starredAt }],
      snapshot: meta.snapshot,
      createdAt: starredAt,
    };
  }
  const hasStar = rec.actions.some((a) => a.type === 'star');
  const needs = !hasStar || rec.repoId === null || !rec.snapshot || rec.status === 'unstarred';
  if (!needs) return null;
  const actions = hasStar ? rec.actions : [{ type: 'star' as const, at: starredAt }, ...rec.actions];
  return {
    ...rec,
    repoId: rec.repoId ?? meta.repoId,
    snapshot: rec.snapshot ?? meta.snapshot,
    status: 'starred',
    actions: actions.sort((x, y) => x.at.localeCompare(y.at)),
    updatedAt: now,
  };
}

/** "AI / 评测数据集/ " → "AI/评测数据集" */
export function normalizeCategory(input: string): string {
  return input
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .join('/');
}

/** 去空白、去 #、去重（不区分大小写，保留第一次出现的写法） */
export function normalizeTags(input: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of input) {
    const t = raw.trim().replace(/^#+/, '').trim();
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return [...seen.values()];
}

const actionId = (a: RepoAction) => `${a.type}@${a.at}@${a.to ?? ''}`;

/**
 * 合并本地与远端的同一条记录：
 * - 普通字段（描述、分类、标签、状态）：updatedAt 较新的一方胜出
 * - actions：取并集，按时间排序
 * - snapshot：保留最早采集的那一份
 */
export function mergeRecords(a: RepoRecord, b: RepoRecord): RepoRecord {
  const [newer, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const seen = new Map<string, RepoAction>();
  for (const act of [...older.actions, ...newer.actions]) seen.set(actionId(act), act);
  const actions = [...seen.values()].sort((x, y) => x.at.localeCompare(y.at));

  let snapshot = newer.snapshot ?? older.snapshot;
  if (newer.snapshot && older.snapshot && older.snapshot.capturedAt < newer.snapshot.capturedAt) {
    snapshot = older.snapshot;
  }

  return {
    ...newer,
    schema: Math.max(a.schema, b.schema),
    repoId: newer.repoId ?? older.repoId,
    forkFullName: newer.forkFullName ?? older.forkFullName,
    formerNames: [...new Set([...older.formerNames, ...newer.formerNames])].filter(
      (n) => n.toLowerCase() !== newer.fullName.toLowerCase(),
    ),
    snapshot,
    actions,
    createdAt: older.createdAt < newer.createdAt ? older.createdAt : newer.createdAt,
  };
}

export function lastActionAt(rec: RepoRecord, type: RepoAction['type']): string | null {
  for (let i = rec.actions.length - 1; i >= 0; i--) {
    const a = rec.actions[i];
    if (a?.type === type) return a.at;
  }
  return null;
}

/** 校验从远端读到的 JSON，返回规范化后的记录；不合法返回 null */
export function parseRemoteRecord(text: string): RepoRecord | null {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  const r = o as Partial<RepoRecord>;
  if (typeof r.fullName !== 'string' || !r.fullName.includes('/')) return null;
  const epoch = new Date(0).toISOString();
  return {
    schema: typeof r.schema === 'number' ? r.schema : SCHEMA_VERSION,
    platform: typeof r.platform === 'string' && r.platform ? r.platform : DEFAULT_PLATFORM,
    repoId: typeof r.repoId === 'number' ? r.repoId : null,
    fullName: r.fullName,
    status: r.status === 'unstarred' || r.status === 'forked' ? r.status : 'starred',
    note: typeof r.note === 'string' ? r.note : '',
    category: typeof r.category === 'string' ? r.category : '',
    tags: Array.isArray(r.tags) ? normalizeTags(r.tags.filter((t): t is string => typeof t === 'string')) : [],
    noteBy: r.noteBy === 'agent' ? 'agent' : 'user',
    actions: Array.isArray(r.actions) ? r.actions.filter((a) => a && typeof a.at === 'string') : [],
    forkFullName: typeof r.forkFullName === 'string' ? r.forkFullName : null,
    formerNames: Array.isArray(r.formerNames) ? r.formerNames.filter((n): n is string => typeof n === 'string') : [],
    snapshot: r.snapshot && typeof r.snapshot === 'object' ? r.snapshot : null,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : epoch,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : epoch,
  };
}

/** 写入笔记仓库的 JSON 文本（固定字段顺序，便于 diff） */
export function serializeRecord(rec: RepoRecord): string {
  const out: RepoRecord = {
    schema: rec.schema,
    platform: rec.platform ?? DEFAULT_PLATFORM,
    repoId: rec.repoId,
    fullName: rec.fullName,
    status: rec.status,
    note: rec.note,
    category: rec.category,
    tags: rec.tags,
    noteBy: rec.noteBy,
    actions: rec.actions,
    forkFullName: rec.forkFullName,
    formerNames: rec.formerNames,
    snapshot: rec.snapshot,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
  // GitHub 记录不写 platform 字段：和旧版文件保持一致，升级后不会把所有文件重写一遍
  const { platform, ...rest } = out;
  return JSON.stringify(platform === DEFAULT_PLATFORM ? rest : out, null, 2) + '\n';
}

/** 待补充：还没写描述 */
export function needsNote(rec: RepoRecord): boolean {
  return !rec.note;
}

/** 待确认：描述由 AI（MCP）整理，用户还没确认过 */
export function needsReview(rec: RepoRecord): boolean {
  return !!rec.note && rec.noteBy === 'agent';
}
