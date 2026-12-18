/**
 * StarDesk MCP 服务（stdio）。
 *
 * 让本地 AI 助手（Claude Code / Cursor / Claude Desktop）搜索你的 Star 收藏，
 * 并帮你整理描述、分类、标签。数据就在你自己的笔记仓库里，插件每 5 分钟拉取一次。
 *
 * 数据源：STARS_DIR（本地 clone + 系统 git，无需令牌）> GITHUB_TOKEN > gh CLI 登录凭证。
 */
import { execFile } from 'node:child_process';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { resolveConfig, type Config } from './config';
import { GitStore, validateGitDir } from './git-store';
import { organizePrompt, parseOrganizeLimit } from './prompt';
import { collectionStats, findRecord, MAX_LIMIT, searchRecords, toCompactItem, truncateText } from './query';
import { describeError, StarStore, type Store } from './store';
import { lastActionAt, needsReview } from '../../src/core/records';
import { DEFAULT_PLATFORM, parseQualifiedName, platformKind, platformWeb } from '../../src/core/model';
import { createForgeClient } from '../../src/core/forges';
import { PLATFORM_DEFAULTS } from '../../src/core/accounts';

/** 匿名读取 Gitee / GitLab / Gitea 公开仓库的 README */
async function readForgeReadme(platform: string, fullName: string): Promise<string | null> {
  const kind = platformKind(platform);
  const web = platformWeb(platform);
  const client = createForgeClient({ kind, api: PLATFORM_DEFAULTS[kind].api(web), token: '' });
  return client ? client.getReadmeRaw(fullName).catch(() => null) : null;
}

const VERSION = '0.2.0';
const README_DEFAULT_CHARS = 15000;
const README_MAX_CHARS = 60000;
// owner/repo；其他平台带前缀，如 gitee:owner/repo、gitlab@git.company.com:group/sub/repo
const FULL_NAME_RE = /^(?:[a-z0-9@._-]+:)?[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)+$/;

const configError = (message: string): never => {
  console.error(`[stardesk-mcp] 配置错误：\n${message}`);
  process.exit(1);
};

/** 读取 gh CLI 的登录凭证（gh 没装 / 没登录时返回 null） */
const readGhToken = (): Promise<string | null> =>
  new Promise((resolve) => {
    execFile('gh', ['auth', 'token'], { timeout: 5000, windowsHide: true, encoding: 'utf8' }, (err, stdout) =>
      resolve(err ? null : stdout.trim() || null),
    );
  });

/** 按配置创建数据源；配置有误时在 stderr 说明原因并退出 */
async function createStore(): Promise<{ cfg: Config; store: Store }> {
  const cfg = await resolveConfig(process.env, readGhToken);
  if ('error' in cfg) return configError(cfg.error);
  if (cfg.mode === 'git') {
    const v = await validateGitDir(cfg.dir);
    if ('error' in v) return configError(v.error);
    return { cfg, store: new GitStore({ dir: v.dir }) };
  }
  if (cfg.tokenSource === 'gh') console.error('[stardesk-mcp] 使用 gh CLI 的登录凭证');
  return { cfg, store: new StarStore({ token: cfg.token, owner: cfg.owner, repo: cfg.repo }) };
}

const { cfg, store } = await createStore();

/** 附加同步提示（git 模式离线 / 没有上游时） */
const withSync = (data: object) => {
  const w = store.syncWarning();
  return w ? { ...data, sync_warning: w } : data;
};
const json = (data: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });
const fail = (message: string): CallToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

/** 统一捕获异常，转成工具错误返回给 AI，而不是让整个服务崩掉 */
async function guard(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (e) {
    return fail(cfg.mode === 'api' ? describeError(e, cfg.storeRepo, cfg.tokenSource) : describeError(e, store.label));
  }
}

const fullNameSchema = z
  .string()
  .trim()
  .regex(FULL_NAME_RE, '格式应为 owner/repo')
  .describe('仓库全名 owner/repo，如 "vercel/next.js"；GitHub 以外的平台带前缀，如 "gitee:dromara/hutool"（以 search_stars 返回的 full_name 为准）');

const server = new McpServer(
  { name: 'stardesk', version: VERSION },
  {
    instructions:
      '访问用户的 StarDesk（描述、分类、标签）。先用 list_categories 了解分类体系，用 search_stars 搜索；' +
      '整理时用 get_readme 了解项目，再用 update_notes 写回。AI 不会覆盖用户亲手写的描述和分类。',
  },
);

server.registerTool(
  'list_categories',
  {
    title: '分类与统计',
    description:
      '列出 Star 收藏的全部分类、标签（含数量）和总体统计。整理或搜索前先调用它了解已有分类体系。\n' +
      'List all categories and tags with counts, plus totals: total, by_status, needs_note (no description yet), needs_review (written by AI, not confirmed by user).',
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  () => guard(async () => json(withSync({ store: store.label, mode: store.mode, ...collectionStats(await store.all()) }))),
);

server.registerTool(
  'search_stars',
  {
    title: '搜索 Star',
    description:
      '在用户的 Star 收藏中搜索 / 筛选，按最近 Star 时间倒序。query 在项目名（含改名前的旧名）、描述、分类、标签、仓库简介、topics 中做不区分大小写的子串匹配，多个词用空格分隔表示同时包含（AND）。默认不含已取消 Star 的项目。\n' +
      'Search the user\'s starred repos. All filters are optional and combined with AND. Returns total_matched and compact items.',
    inputSchema: {
      query: z.string().optional().describe('关键词，空格分隔 = AND。Keywords, space-separated = AND'),
      category: z
        .string()
        .optional()
        .describe('分类，精确或前缀匹配（"AI" 也匹配 "AI/评测"）；"未分类" 匹配没有分类的项目'),
      tag: z.string().optional().describe('标签，不区分大小写精确匹配'),
      language: z.string().optional().describe('主要编程语言，如 "Python"'),
      status: z
        .enum(['starred', 'unstarred', 'forked', 'all'])
        .optional()
        .describe('状态；默认返回除 unstarred（已取消 Star）以外的全部'),
      needs_note: z.boolean().optional().describe('true：只返回还没写描述的项目；false：只返回已写描述的'),
      limit: z.number().int().min(1).max(MAX_LIMIT).optional().describe(`返回条数，默认 30，最多 ${MAX_LIMIT}`),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  (args) =>
    guard(async () =>
      json(
        withSync(searchRecords(await store.all(), {
          query: args.query,
          category: args.category,
          tag: args.tag,
          language: args.language,
          status: args.status,
          needsNote: args.needs_note,
          limit: args.limit,
        })),
      ),
    ),
);

server.registerTool(
  'get_repo',
  {
    title: '查看笔记详情',
    description:
      '查看收藏中某个项目的完整记录：描述、分类、标签、Star/Fork 历史、Star 时的仓库快照（简介、语言、版本等）。\n' +
      'Get the full stored record for one repo in the collection (case-insensitive full_name).',
    inputSchema: { full_name: fullNameSchema },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  ({ full_name }) =>
    guard(async () => {
      const rec = findRecord(await store.all(), full_name);
      if (!rec) return fail(`收藏中没有 ${full_name}。可以用 search_stars 搜索，或用 get_readme 查看任意公开仓库。`);
      const { formerNames, ...rest } = rec;
      return json({
        ...rest,
        ...(formerNames?.length ? { former_names: formerNames } : {}),
        url: `https://github.com/${rec.fullName}`,
        starred_at: lastActionAt(rec, 'star'),
        needs_review: needsReview(rec),
        summary: toCompactItem(rec),
      });
    }),
);

server.registerTool(
  'get_readme',
  {
    title: '读取 README',
    description:
      '读取任意公开仓库（不限于收藏）的 README 原文（markdown），用于了解项目是做什么的。过长会截断，结果里 truncated=true 时说明内容不完整。\n' +
      'Fetch the raw README markdown of any public repo (GitHub, or gitee:/gitlab:/gitea@host: prefixed). Long READMEs are truncated to max_chars.',
    inputSchema: {
      full_name: fullNameSchema,
      max_chars: z
        .number()
        .int()
        .min(500)
        .max(README_MAX_CHARS)
        .optional()
        .describe(`最多返回的字符数，默认 ${README_DEFAULT_CHARS}，最多 ${README_MAX_CHARS}`),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  ({ full_name, max_chars }) =>
    guard(async () => {
      // 其他平台（gitee:owner/repo 等）：匿名读取公开仓库
      const q = parseQualifiedName(full_name);
      const raw = q.platform === DEFAULT_PLATFORM ? await store.readme(full_name) : await readForgeReadme(q.platform, q.fullName);
      if (raw === null) return json({ full_name, found: false, message: '该仓库没有 README，或仓库不存在 / 无权访问。' });
      const t = truncateText(raw, max_chars ?? README_DEFAULT_CHARS);
      return json({
        full_name,
        found: true,
        truncated: t.truncated,
        total_chars: t.total_chars,
        ...(t.truncated
          ? { notice: `README 已截断：只返回前 ${t.content.length} / ${t.total_chars} 个字符。需要更多内容可增大 max_chars。` }
          : {}),
        content: t.content,
      });
    }),
);

server.registerTool(
  'update_notes',
  {
    title: '写入整理结果',
    description:
      '为收藏中的项目写入描述（note）、分类（category）、标签（tags），一次最多 50 个，合并为一次提交。\n' +
      '规则：用户亲手写的描述、已有的分类默认不会被覆盖（结果的 skipped 会列出被保护的字段），标签与已有标签合并；只有用户明确要求时才传 overwrite=true。' +
      'AI 写的描述在插件中显示为「待确认」。不在收藏中的项目不会被创建（返回 not_found）。\n' +
      'Write notes/categories/tags for repos already in the collection. Never overwrites user-written notes or existing categories unless overwrite=true.',
    inputSchema: {
      updates: z
        .array(
          z.object({
            full_name: fullNameSchema,
            note: z.string().max(2000).optional().describe('1–2 句中文描述：这是什么、什么时候用'),
            category: z
              .string()
              .max(100)
              .optional()
              .describe('分类，用 / 表示层级，最多两级，如 "AI/评测"；优先用已有分类'),
            tags: z.array(z.string().max(40)).max(10).optional().describe('1–3 个简短标签，与已有标签合并'),
          }),
        )
        .min(1)
        .max(50),
      overwrite: z
        .boolean()
        .optional()
        .describe('为 true 时覆盖用户写的描述和已有分类、并用新标签替换旧标签。仅在用户明确要求时使用，默认 false'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  ({ updates, overwrite }) =>
    guard(async () => {
      const out = await store.update(
        updates.map((u) => ({ fullName: u.full_name, note: u.note, category: u.category, tags: u.tags })),
        overwrite ?? false,
      );
      const count = (s: string) => out.results.filter((r) => r.status === s).length;
      return json({
        committed: out.committed,
        pushed: out.pushed,
        commit: out.commit,
        summary: {
          updated: count('updated'),
          unchanged: count('unchanged'),
          not_found: count('not_found'),
          with_skipped_fields: out.results.filter((r) => r.skipped.length).length,
        },
        results: out.results,
        ...(out.committed && out.pushed ? { notice: '已提交到笔记仓库，浏览器插件会在 5 分钟内同步。' } : {}),
        ...(out.warning ? { warning: out.warning } : {}),
      });
    }),
);

server.registerPrompt(
  'organize_stars',
  {
    title: '整理 Star 收藏',
    description: '让 AI 为还没写描述的 Star 补写中文描述、分类和标签（不会覆盖你自己写的内容）',
    argsSchema: {
      limit: z.string().optional().describe('本次最多整理多少个项目，默认 20'),
      category_hint: z.string().optional().describe('可选：优先整理 / 归入的分类方向，如 "AI"'),
    },
  },
  ({ limit, category_hint }) => ({
    messages: [
      {
        role: 'user',
        content: { type: 'text', text: organizePrompt(parseOrganizeLimit(limit), category_hint) },
      },
    ],
  }),
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    store.mode === 'git'
      ? `stardesk MCP ${VERSION} 已启动（本地仓库 ${store.label}，通过系统 git 同步）`
      : `stardesk MCP ${VERSION} 已启动（笔记仓库 ${store.label}）`,
  );
}

main().catch((e) => {
  console.error('启动失败：', e);
  process.exit(1);
});
