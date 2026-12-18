import Dexie, { type Table } from 'dexie';
import { DEFAULT_PLATFORM, recordKey, type LocalRecord, type RepoLive, type RepoRecord } from './model';

export interface OutboxItem {
  id?: number;
  /** 'repo:<key>' */
  key: string;
  enqueuedAt: number;
  tries: number;
  nextAttemptAt: number;
  lastError?: string;
}

export interface KvItem {
  k: string;
  v: unknown;
}

class StarNotesDB extends Dexie {
  repos!: Table<LocalRecord, string>;
  outbox!: Table<OutboxItem, number>;
  kv!: Table<KvItem, string>;
  live!: Table<LiveRow, string>;

  constructor() {
    // 数据库名沿用最早的名字（改名为 StarDesk 前），避免已有用户的本地数据丢失
    super('github-star-notes');
    this.version(1).stores({
      repos: 'key, repoId, forkKey, category, status, updatedAt',
      outbox: '++id, key, nextAttemptAt',
      kv: 'k',
    });
    // v2：仓库最新状态缓存（新版本提醒、健康度），只存本地
    this.version(2).stores({ live: 'key, checkedAt' });
  }
}

/** live 表的行：RepoLive + 本地提醒状态 */
export interface LiveRow extends RepoLive {
  /** 第一次看到的 latestTag（导入的历史 Star 没有"当时版本"，用它作为对比基线） */
  baselineTag: string | null;
  /** 用户点过"知道了"的版本 */
  seenTag: string | null;
}

export const db = new StarNotesDB();

export async function kvGet<T>(k: string): Promise<T | undefined> {
  return (await db.kv.get(k))?.v as T | undefined;
}

export async function kvSet(k: string, v: unknown): Promise<void> {
  await db.kv.put({ k, v });
}

export function toLocal(rec: RepoRecord): LocalRecord {
  const platform = rec.platform ?? DEFAULT_PLATFORM;
  const local: LocalRecord = { ...rec, platform, key: recordKey(rec.fullName, platform) };
  if (rec.forkFullName) local.forkKey = recordKey(rec.forkFullName, platform);
  else delete local.forkKey;
  return local;
}

export function stripLocal(rec: LocalRecord): RepoRecord {
  const { key: _key, forkKey: _forkKey, ...rest } = rec;
  // 兼容旧版本的本地数据（没有 platform / tags / noteBy / formerNames）
  return { ...rest, platform: rest.platform ?? DEFAULT_PLATFORM, tags: rest.tags ?? [], noteBy: rest.noteBy ?? 'user', formerNames: rest.formerNames ?? [] };
}

export async function getRecord(fullName: string, platform: string = DEFAULT_PLATFORM): Promise<RepoRecord | undefined> {
  const r = await db.repos.get(recordKey(fullName, platform));
  return r && stripLocal(r);
}

export async function getRecordByRepoId(repoId: number, platform: string = DEFAULT_PLATFORM): Promise<RepoRecord | undefined> {
  const r = await db.repos
    .where('repoId')
    .equals(repoId)
    .filter((x) => (x.platform ?? DEFAULT_PLATFORM) === platform)
    .first();
  return r && stripLocal(r);
}

/** 项目页查找：既可能是原仓库，也可能是自己 fork 出来的仓库 */
export async function getRecordForPage(fullName: string, platform: string = DEFAULT_PLATFORM): Promise<RepoRecord | undefined> {
  const key = recordKey(fullName, platform);
  const r = (await db.repos.get(key)) ?? (await db.repos.where('forkKey').equals(key).first());
  return r && stripLocal(r);
}

/** 保存记录；仓库改名（fullName 变化）时删除旧键 */
export async function putRecord(rec: RepoRecord, oldFullName?: string): Promise<void> {
  const local = toLocal(rec);
  await db.transaction('rw', db.repos, async () => {
    const oldKey = oldFullName && recordKey(oldFullName, local.platform);
    if (oldKey && oldKey !== local.key) {
      await db.repos.delete(oldKey);
    }
    await db.repos.put(local);
  });
}

export async function allRecords(): Promise<RepoRecord[]> {
  return (await db.repos.toArray()).map(stripLocal);
}

/** 已有分类，按使用次数降序 */
export async function listCategories(): Promise<string[]> {
  const counts = new Map<string, number>();
  await db.repos.each((r) => {
    if (r.category) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** 已有标签，按使用次数降序 */
export async function listTags(): Promise<string[]> {
  const counts = new Map<string, number>();
  await db.repos.each((r) => {
    for (const t of r.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}
