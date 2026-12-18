import { describe, expect, it, vi } from 'vitest';
import type { RepoRecord } from '../src/core/model';
import { newRecord, parseRemoteRecord } from '../src/core/records';
import { parseConfig, resolveConfig } from '../mcp/src/config';
import { organizePrompt, parseOrganizeLimit } from '../mcp/src/prompt';
import { commitFilesFor, commitMessage, planUpdates } from '../mcp/src/updates';

const T0 = '2026-01-01T00:00:00.000Z';
const NOW = '2026-12-17T00:00:00.000Z';

const rec = (fullName: string, patch: Partial<RepoRecord> = {}): RepoRecord => ({
  ...newRecord(fullName, T0),
  ...patch,
});

const records = [
  rec('user/written', { note: '我自己写的', category: '工具', tags: ['cli'] }),
  rec('agent/written', { note: 'AI 之前写的', noteBy: 'agent' }),
  rec('empty/one'),
];

describe('planUpdates', () => {
  it('保护用户内容、合并标签、报告 not_found', () => {
    const plan = planUpdates(
      records,
      [
        { fullName: 'USER/Written', note: '新描述', category: 'AI', tags: ['Rust'] },
        { fullName: 'agent/written', note: '更好的描述' },
        { fullName: 'empty/one', note: '空的补上', category: ' AI / 评测 ', tags: ['LLM', 'llm'] },
        { fullName: 'not/here', note: 'x' },
      ],
      NOW,
    );
    expect(plan.results.map((r) => [r.full_name, r.status, r.skipped])).toEqual([
      ['user/written', 'updated', ['note', 'category']],
      ['agent/written', 'updated', []],
      ['empty/one', 'updated', []],
      ['not/here', 'not_found', []],
    ]);
    const byName = new Map(plan.changed.map((r) => [r.fullName, r]));
    // 用户写的描述不变，noteBy 仍为 user；只合并了标签
    expect(byName.get('user/written')).toMatchObject({ note: '我自己写的', noteBy: 'user', category: '工具', tags: ['cli', 'Rust'] });
    expect(byName.get('agent/written')).toMatchObject({ note: '更好的描述', noteBy: 'agent', updatedAt: NOW });
    expect(byName.get('empty/one')).toMatchObject({ note: '空的补上', noteBy: 'agent', category: 'AI/评测', tags: ['LLM'] });
    expect(plan.all).toHaveLength(3);
    // 不创建新记录
    expect(plan.all.some((r) => r.fullName === 'not/here')).toBe(false);
    // 原数组不被修改
    expect(records[2]!.note).toBe('');
  });

  it('overwrite=true 时覆盖用户内容', () => {
    const plan = planUpdates(records, [{ fullName: 'user/written', note: '新描述', category: 'AI', tags: ['Rust'] }], NOW, true);
    expect(plan.results[0]).toMatchObject({ status: 'updated', skipped: [] });
    expect(plan.changed[0]).toMatchObject({ note: '新描述', noteBy: 'agent', category: 'AI', tags: ['Rust'] });
  });

  it('没有变化时 unchanged，不产生改动', () => {
    const plan = planUpdates(records, [{ fullName: 'user/written', note: '别的', tags: ['CLI'] }], NOW);
    expect(plan.results[0]).toMatchObject({ status: 'unchanged', skipped: ['note'] });
    expect(plan.changed).toEqual([]);
  });

  it('同一项目出现两次时依次应用，只提交一次', () => {
    const plan = planUpdates(
      records,
      [
        { fullName: 'empty/one', note: '第一版' },
        { fullName: 'empty/one', tags: ['x'] },
      ],
      NOW,
    );
    expect(plan.changed).toHaveLength(1);
    expect(plan.changed[0]).toMatchObject({ note: '第一版', tags: ['x'] });
  });
});

describe('commitFilesFor', () => {
  it('写入变化的记录 + README', () => {
    const plan = planUpdates(records, [{ fullName: 'empty/one', note: '补上' }], NOW);
    const files = commitFilesFor(plan, NOW);
    expect(files.map((f) => f.path)).toEqual(['repos/empty__one.json', 'README.md']);
    expect(parseRemoteRecord(files[0]!.content)?.note).toBe('补上');
    expect(files[1]!.content).toContain('共 3 个项目');
    expect(files[1]!.content).toContain('补上');
    expect(commitMessage(3)).toBe('agent: 整理 3 个项目');
  });
});

describe('parseConfig', () => {
  it('解析令牌模式配置', () => {
    expect(parseConfig({ GITHUB_TOKEN: ' t ', STARS_REPO: 'octo/my-github-stars' })).toEqual({
      mode: 'api',
      token: 't',
      tokenSource: 'env',
      owner: 'octo',
      repo: 'my-github-stars',
      storeRepo: 'octo/my-github-stars',
    });
  });
  it('缺失或格式错误时给出说明', () => {
    const missing = parseConfig({});
    expect('error' in missing && missing.error).toMatch(/STARS_DIR[\s\S]*gh auth login[\s\S]*GITHUB_TOKEN/);
    const bad = parseConfig({ GITHUB_TOKEN: 't', STARS_REPO: 'my-github-stars' });
    expect('error' in bad && bad.error).toMatch(/格式不正确/);
    const noRepo = parseConfig({ GITHUB_TOKEN: 't' });
    expect('error' in noRepo && noRepo.error).toMatch(/STARS_REPO/);
  });
  it('STARS_DIR 优先于令牌，支持 ~，必须是绝对路径', () => {
    expect(parseConfig({ STARS_DIR: '/x/stars', GITHUB_TOKEN: 't', STARS_REPO: 'o/r' })).toEqual({ mode: 'git', dir: '/x/stars' });
    expect(parseConfig({ STARS_DIR: '~/stars', HOME: '/home/me' })).toEqual({ mode: 'git', dir: '/home/me/stars' });
    const rel = parseConfig({ STARS_DIR: 'stars' });
    expect('error' in rel && rel.error).toMatch(/绝对路径/);
  });
});

describe('resolveConfig', () => {
  const noGh = vi.fn(async () => null);
  it('有 GITHUB_TOKEN 或 STARS_DIR 时不调用 gh', async () => {
    noGh.mockClear();
    expect(await resolveConfig({ GITHUB_TOKEN: 't', STARS_REPO: 'o/r' }, noGh)).toMatchObject({ mode: 'api', token: 't', tokenSource: 'env' });
    expect(await resolveConfig({ STARS_DIR: '/d' }, noGh)).toEqual({ mode: 'git', dir: '/d' });
    expect(noGh).not.toHaveBeenCalled();
  });
  it('只有 STARS_REPO 时使用 gh CLI 的令牌', async () => {
    expect(await resolveConfig({ STARS_REPO: 'o/r' }, async () => 'gho_x\n')).toEqual({
      mode: 'api',
      token: 'gho_x',
      tokenSource: 'gh',
      owner: 'o',
      repo: 'r',
      storeRepo: 'o/r',
    });
  });
  it('gh 不可用时列出三种配置方式', async () => {
    const c = await resolveConfig({ STARS_REPO: 'o/r' }, noGh);
    expect('error' in c && c.error).toMatch(/gh[\s\S]*STARS_DIR[\s\S]*gh auth login[\s\S]*GITHUB_TOKEN/);
  });
});

describe('planUpdates 改名', () => {
  it('用改名前的旧名也能更新到现在的记录', () => {
    const renamed = rec('new/name', { formerNames: ['old/name'] });
    const plan = planUpdates([renamed], [{ fullName: 'Old/Name', note: '描述' }], NOW);
    expect(plan.results[0]).toMatchObject({ full_name: 'new/name', status: 'updated' });
    expect(plan.changed[0]).toMatchObject({ fullName: 'new/name', note: '描述' });
  });
});

describe('organize prompt', () => {
  it('解析 limit', () => {
    expect(parseOrganizeLimit(undefined)).toBe(20);
    expect(parseOrganizeLimit('5')).toBe(5);
    expect(parseOrganizeLimit('abc')).toBe(20);
    expect(parseOrganizeLimit('0')).toBe(20);
    expect(parseOrganizeLimit('1000')).toBe(100);
  });
  it('包含关键步骤', () => {
    const text = organizePrompt(7, 'AI');
    for (const s of ['list_categories', 'search_stars', 'needs_note: true, limit: 7', 'get_readme', 'update_notes', '「AI」']) {
      expect(text).toContain(s);
    }
    expect(organizePrompt(7)).not.toContain('优先整理与');
  });
});
