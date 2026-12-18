/**
 * 私密仓库读写（浏览器插件与 MCP 服务共用，只依赖 fetch）。
 *
 * 写：Git Data API，一次提交写入任意多个文件（导入 1000 个 Star 也只有 1 个 commit）
 * 读：首次整包下载 zipball；之后用 compare 只拉变化的文件
 */
import { strFromU8, unzipSync } from 'fflate';
import { GitHubClient, GitHubError } from './github-api';
import type { RepoRecord } from './model';
import { fullNameFromFilePath } from './paths';
import { parseRemoteRecord } from './records';

export interface StoreRef {
  owner: string;
  repo: string;
  branch: string;
}

export async function resolveBranch(client: GitHubClient, owner: string, repo: string): Promise<string> {
  return (await client.getRepo(`${owner}/${repo}`)).default_branch || 'main';
}

/** 返回分支 head；仓库为空时先写一个 README 初始化 */
export async function ensureHead(client: GitHubClient, ref: StoreRef): Promise<string> {
  const head = await client.getBranchHead(ref.owner, ref.repo, ref.branch);
  if (head) return head;
  await client.putFile(ref.owner, ref.repo, 'README.md', '# 我的 StarDesk\n', 'init');
  const after = await client.getBranchHead(ref.owner, ref.repo, ref.branch);
  if (!after) throw new Error('初始化私密仓库失败');
  return after;
}

/**
 * 基于 parent 提交写入多个文件并快进分支。
 * 远端在此期间有新提交时抛出 ConflictError，调用方应重新拉取、合并后重试。
 */
export async function commitFiles(
  client: GitHubClient,
  ref: StoreRef,
  parent: string,
  files: { path: string; content: string }[],
  message: string,
  deletions: string[] = [],
): Promise<string> {
  const baseTree = await client.getCommitTree(ref.owner, ref.repo, parent);
  const tree = await client.createTree(ref.owner, ref.repo, baseTree, files, deletions);
  const commit = await client.createCommit(ref.owner, ref.repo, message, tree, parent);
  try {
    await client.updateBranch(ref.owner, ref.repo, ref.branch, commit);
  } catch (e) {
    if (e instanceof GitHubError && (e.status === 422 || e.status === 409)) throw new ConflictError();
    throw e;
  }
  return commit;
}

export class ConflictError extends Error {
  constructor() {
    super('远端有新的提交，需要重新合并');
    this.name = 'ConflictError';
  }
}

/** 读取某个提交下的全部记录（zipball 一次下载） */
export async function readAllRecords(client: GitHubClient, ref: StoreRef, head: string): Promise<RepoRecord[]> {
  const zip = await client.downloadZip(ref.owner, ref.repo, head);
  if (!zip) return [];
  const out: RepoRecord[] = [];
  for (const [name, bytes] of Object.entries(unzipSync(zip))) {
    // zip 内路径形如 "<owner>-<repo>-<sha>/repos/a__b.json"
    const path = name.slice(name.indexOf('/') + 1);
    if (!fullNameFromFilePath(path)) continue;
    const rec = parseRemoteRecord(strFromU8(bytes));
    if (rec) out.push(rec);
  }
  return out;
}

/**
 * 读取 base → head 之间变化的记录。
 * 变化太多（compare 被截断）时返回 null，调用方应改用 readAllRecords。
 */
export async function readChangedRecords(
  client: GitHubClient,
  ref: StoreRef,
  base: string,
  head: string,
): Promise<RepoRecord[] | null> {
  const { files, truncated } = await client.compare(ref.owner, ref.repo, base, head);
  if (truncated) return null;
  const changed = files.filter((f) => f.status !== 'removed' && fullNameFromFilePath(f.filename));
  const out: RepoRecord[] = [];
  // 小并发，避免触发二级限流
  for (let i = 0; i < changed.length; i += 6) {
    const batch = changed.slice(i, i + 6);
    const texts = await Promise.all(batch.map((f) => client.getRawFile(ref.owner, ref.repo, f.filename, head)));
    for (const t of texts) {
      const rec = t ? parseRemoteRecord(t) : null;
      if (rec) out.push(rec);
    }
  }
  return out;
}
