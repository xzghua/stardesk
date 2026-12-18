/**
 * 批量应用 AI 的整理结果。纯函数：输入当前全部记录，输出逐条结果与要提交的文件。
 * 写入规则见 src/core/agent.ts（不覆盖用户亲手写的描述 / 分类，标签合并）。
 */
import { applyAgentUpdate, type AgentUpdate, type AgentUpdateResult } from '../../src/core/agent';
import { parseQualifiedName, recordKey, type RepoRecord } from '../../src/core/model';
import { recordFilePath } from '../../src/core/paths';
import { buildReadme } from '../../src/core/readme';
import { serializeRecord } from '../../src/core/records';

export interface UpdateItemResult {
  full_name: string;
  status: AgentUpdateResult['status'];
  /** 因保护用户已写内容而未改的字段 */
  skipped: AgentUpdateResult['skipped'];
  /** 更新后的值（仅 updated 时） */
  note?: string;
  category?: string;
  tags?: string[];
}

export interface UpdatePlan {
  results: UpdateItemResult[];
  /** 有变化的记录（同一项目出现多次时只保留最终结果） */
  changed: RepoRecord[];
  /** 应用更新后的全部记录 */
  all: RepoRecord[];
}

export function planUpdates(
  records: RepoRecord[],
  updates: AgentUpdate[],
  now: string,
  overwrite = false,
): UpdatePlan {
  const byKey = new Map(records.map((r) => [recordKey(r.fullName, r.platform), r]));
  const changedKeys = new Set<string>();
  const results: UpdateItemResult[] = [];

  // 改名前的旧名 → 现在的 key（AI 可能还在用旧名）
  const aliases = new Map<string, string>();
  for (const r of records) {
    for (const n of r.formerNames ?? []) {
      const k = recordKey(n, r.platform);
      if (!aliases.has(k)) aliases.set(k, recordKey(r.fullName, r.platform));
    }
  }

  for (const u of updates) {
    // "gitee:owner/repo" → recordKey('owner/repo', 'gitee')
    const q = parseQualifiedName(u.fullName);
    let key = recordKey(q.fullName, q.platform);
    if (!byKey.has(key)) key = aliases.get(key) ?? key;
    const res = applyAgentUpdate(byKey.get(key), { ...u, fullName: u.fullName.trim() }, now, overwrite);
    const item: UpdateItemResult = { full_name: res.fullName, status: res.status, skipped: res.skipped };
    if (res.record) {
      byKey.set(key, res.record);
      changedKeys.add(key);
      item.note = res.record.note;
      item.category = res.record.category;
      item.tags = res.record.tags;
    }
    results.push(item);
  }

  const changed = [...changedKeys].map((k) => byKey.get(k)!).filter(Boolean);
  return { results, changed, all: [...byKey.values()] };
}

/** 一次提交要写入的文件：变化的记录 + 重新生成的 README */
export function commitFilesFor(plan: UpdatePlan, now: string): { path: string; content: string }[] {
  return [
    ...plan.changed.map((r) => ({ path: recordFilePath(r), content: serializeRecord(r) })),
    { path: 'README.md', content: buildReadme(plan.all, now) },
  ];
}

export const commitMessage = (n: number) => `agent: 整理 ${n} 个项目`;
