/**
 * AI（通过 MCP）修改笔记时的规则。纯函数，插件与 MCP 服务共用。
 *
 * 原则：AI 不覆盖用户亲手写的内容，除非显式要求 overwrite。
 * - 描述：用户写过的不动；空的或 AI 写的可以改（标记 noteBy = agent，界面提示"待确认"）
 * - 分类：为空时才填
 * - 标签：与已有标签合并
 */
import type { RepoRecord } from './model';
import { applyNote, normalizeCategory, normalizeTags, type NotePatch } from './records';

export interface AgentUpdate extends NotePatch {
  fullName: string;
}

export interface AgentUpdateResult {
  fullName: string;
  status: 'updated' | 'unchanged' | 'not_found';
  /** 因保护用户内容而跳过的字段 */
  skipped: ('note' | 'category')[];
  record?: RepoRecord;
}

export function applyAgentUpdate(
  rec: RepoRecord | undefined,
  u: AgentUpdate,
  now: string,
  overwrite = false,
): AgentUpdateResult {
  if (!rec) return { fullName: u.fullName, status: 'not_found', skipped: [] };
  const skipped: AgentUpdateResult['skipped'] = [];
  const patch: NotePatch = {};

  if (u.note !== undefined && u.note.trim()) {
    const userWrote = !!rec.note && rec.noteBy === 'user';
    if (userWrote && !overwrite) skipped.push('note');
    else if (u.note.trim() !== rec.note) patch.note = u.note;
  }
  if (u.category !== undefined && normalizeCategory(u.category)) {
    if (rec.category && !overwrite) {
      if (normalizeCategory(u.category) !== rec.category) skipped.push('category');
    } else if (normalizeCategory(u.category) !== rec.category) patch.category = u.category;
  }
  if (u.tags?.length) {
    const merged = normalizeTags(overwrite ? u.tags : [...rec.tags, ...u.tags]);
    if (merged.join('\n') !== rec.tags.join('\n')) patch.tags = merged;
  }

  if (!Object.keys(patch).length) return { fullName: rec.fullName, status: 'unchanged', skipped };
  // 只改分类/标签时不应把用户写的描述标成 AI 写的：applyNote 只在 patch.note 存在时改 noteBy
  const next = applyNote(rec, rec.fullName, patch, now, 'agent');
  return { fullName: rec.fullName, status: 'updated', skipped, record: next };
}
