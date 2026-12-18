/**
 * GitHub 以外平台的数据采集：Star 时的元数据快照、导入历史 Star、刷新最新版本 / 健康度。
 */
import type { Account } from './accounts';
import { getRecord, getRecordByRepoId, putRecord, db } from './db';
import { createForgeClient, toSnapshot, type ForgeClient, type ForgeRepo } from './forges';
import { recordKey } from './model';
import { applyImportedStar, applyUnstar } from './records';
import { getConfig } from './settings';
import type { RepoMeta } from './repo-meta';

export async function accountOf(platform: string): Promise<Account | undefined> {
  return (await getConfig()).accounts.find((a) => a.id === platform);
}

/** 平台的 API 客户端；没有配置这个平台时用匿名客户端（只能读公开仓库）——自建实例拿不到地址则返回 null */
export async function forgeClientFor(platform: string): Promise<ForgeClient | null> {
  const acc = await accountOf(platform);
  return acc ? createForgeClient(acc) : null;
}

export async function fetchForgeMeta(client: ForgeClient, fullName: string): Promise<RepoMeta> {
  const repo = await client.getRepo(fullName);
  const tag = await client.getLatestTag(repo.fullName).catch(() => null);
  return { repoId: repo.id, fullName: repo.fullName, snapshot: toSnapshot(repo, tag) };
}

export interface ForgeImportProgress {
  page: number;
  scanned: number;
  added: number;
  updated: number;
  unstarred: number;
  done: boolean;
}

/**
 * 导入某个平台上的全部 Star。
 * enqueue / rename / upsertLive 由 sync.ts 传入（避免循环依赖）。
 */
export async function importForgeStars(
  platform: string,
  hooks: {
    enqueue: (fullName: string, platform: string) => Promise<void>;
    upsertLive: (key: string, repo: ForgeRepo) => Promise<void>;
  },
  onProgress: (p: ForgeImportProgress) => void,
): Promise<ForgeImportProgress> {
  const acc = await accountOf(platform);
  if (!acc?.token) throw new Error('请先在设置页填写这个平台的令牌');
  const client = createForgeClient(acc);
  if (!client) throw new Error(`不支持的平台：${platform}`);
  const p: ForgeImportProgress = { page: 0, scanned: 0, added: 0, updated: 0, unstarred: 0, done: false };
  const seen = new Set<string>();
  const now = new Date().toISOString();

  for (let page = 1; page < 1000; page++) {
    p.page = page;
    const { items, hasNext } = await client.listStarred(page);
    for (const { starredAt, repo } of items) {
      p.scanned++;
      seen.add(recordKey(repo.fullName, platform));
      const local = (await getRecordByRepoId(repo.id, platform)) ?? (await getRecord(repo.fullName, platform));
      const next = applyImportedStar(
        local,
        starredAt ?? now,
        { repoId: repo.id, fullName: repo.fullName, snapshot: toSnapshot(repo, null, 'import') },
        now,
        platform,
      );
      if (next) {
        await putRecord(next, local?.fullName);
        await hooks.enqueue(next.fullName, platform);
        if (local) p.updated++;
        else p.added++;
      }
      await hooks.upsertLive(recordKey(repo.fullName, platform), repo);
    }
    onProgress({ ...p });
    if (!hasNext || !items.length) break;
  }

  // 平台上已经取消、本地还标着已 Star 的
  const stale = await db.repos
    .where('status')
    .equals('starred')
    .filter((r) => r.platform === platform && !seen.has(r.key))
    .toArray();
  for (const r of stale) {
    const rec = await getRecord(r.fullName, platform);
    if (!rec) continue;
    await putRecord(applyUnstar(rec, now));
    await hooks.enqueue(rec.fullName, platform);
    p.unstarred++;
  }
  p.done = true;
  onProgress({ ...p });
  return p;
}
