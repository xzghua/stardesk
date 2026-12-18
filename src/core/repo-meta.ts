import type { RepoSnapshot } from './model';
import type { GitHubClient } from './github-api';

export interface RepoMeta {
  repoId: number;
  fullName: string;
  snapshot: RepoSnapshot;
}

/** 采集仓库元数据：基本信息 + 最新 release（没有则取默认分支 commit） */
export async function fetchRepoMeta(client: GitHubClient, fullName: string): Promise<RepoMeta> {
  const repo = await client.getRepo(fullName);
  const release = await client.getLatestRelease(repo.full_name).catch(() => null);
  let sha: string | null = null;
  if (!release) {
    sha = (await client.getCommit(repo.full_name, repo.default_branch).catch(() => null))?.sha ?? null;
  }
  return {
    repoId: repo.id,
    fullName: repo.full_name,
    snapshot: {
      capturedAt: new Date().toISOString(),
      description: repo.description,
      language: repo.language,
      topics: repo.topics ?? [],
      stars: repo.stargazers_count,
      license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : (repo.license?.name ?? null),
      defaultBranch: repo.default_branch,
      archived: repo.archived,
      version: { tag: release?.tag_name ?? null, sha },
    },
  };
}
