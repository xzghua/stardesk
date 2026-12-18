/**
 * 从环境变量解析配置。
 *
 * 三种方式（优先级从高到低）：
 * 1. STARS_DIR：私密仓库的本地 clone，用系统 git 读写（不需要给 MCP 服务任何令牌）
 * 2. GITHUB_TOKEN + STARS_REPO：GitHub API
 * 3. 只有 STARS_REPO：借用 gh CLI 的登录凭证（`gh auth token`）走 GitHub API
 */
export interface GitConfig {
  mode: 'git';
  /** 本地 clone 的绝对路径 */
  dir: string;
}

export interface ApiConfig {
  mode: 'api';
  token: string;
  /** 令牌来源：环境变量 GITHUB_TOKEN，或 gh CLI */
  tokenSource: 'env' | 'gh';
  owner: string;
  repo: string;
  /** owner/name */
  storeRepo: string;
}

export type Config = GitConfig | ApiConfig;

const STORE_RE = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/;
/** 绝对路径：/x、C:\x、C:/x、\\server\share（不引入 node:path，config 也被浏览器端类型检查覆盖） */
const ABSOLUTE_RE = /^(?:\/|[A-Za-z]:[\\/]|\\\\)/;

export const SETUP_HELP = [
  '请任选一种方式配置：',
  '  1. 本地 clone（推荐，不需要令牌）：STARS_DIR=/绝对路径/my-github-stars —— 先 git clone 你的私密仓库，读写用你电脑上现有的 git 凭证',
  '  2. gh CLI：STARS_REPO=owner/my-github-stars，并先执行 gh auth login',
  '  3. 令牌：GITHUB_TOKEN=github_pat_xxx 和 STARS_REPO=owner/my-github-stars（fine-grained 令牌，对私密仓库有 Contents 读写权限）',
].join('\n');

/**
 * 纯函数解析（不读 process、不执行命令，便于测试）。
 * 返回 token 为空的 ApiConfig 表示需要再尝试 gh CLI（见 resolveConfig）。
 */
export function parseConfig(env: Record<string, string | undefined>): Config | { error: string } {
  const dirRaw = env.STARS_DIR?.trim() ?? '';
  if (dirRaw) {
    const home = env.HOME?.trim();
    const dir = dirRaw === '~' && home ? home : dirRaw.startsWith('~/') && home ? `${home}${dirRaw.slice(1)}` : dirRaw;
    if (!ABSOLUTE_RE.test(dir)) return { error: `STARS_DIR 必须是绝对路径，当前为 "${dirRaw}"。` };
    return { mode: 'git', dir };
  }

  const token = env.GITHUB_TOKEN?.trim() ?? '';
  const storeRepo = env.STARS_REPO?.trim() ?? '';
  if (!storeRepo) {
    return {
      error: token
        ? '缺少环境变量 STARS_REPO：格式为 owner/name，例如 octocat/my-github-stars。'
        : `没有配置私密仓库。\n${SETUP_HELP}`,
    };
  }
  const m = STORE_RE.exec(storeRepo);
  if (!m) return { error: `STARS_REPO 格式不正确："${storeRepo}"，应为 owner/name，例如 octocat/my-github-stars。` };
  return { mode: 'api', token, tokenSource: 'env', owner: m[1]!, repo: m[2]!, storeRepo };
}

/** 读取 gh CLI 的令牌；没装 / 没登录返回 null */
export type GhTokenReader = () => Promise<string | null>;

/** 解析配置；只配了 STARS_REPO 时尝试 gh CLI 的登录凭证 */
export async function resolveConfig(
  env: Record<string, string | undefined>,
  readGhToken: GhTokenReader,
): Promise<Config | { error: string }> {
  const c = parseConfig(env);
  if ('error' in c || c.mode === 'git' || c.token) return c;
  const token = (await readGhToken())?.trim();
  if (!token) {
    return {
      error: `没有可用的 GitHub 凭证：未设置 GITHUB_TOKEN，也无法从 gh CLI 取得登录凭证（gh 未安装或未执行 gh auth login）。\n${SETUP_HELP}`,
    };
  }
  return { ...c, token, tokenSource: 'gh' };
}
