import type { RepoRecord } from './model';
import { serializeRecord } from './records';

/** 导出全部记录为一个 JSON 文件（可直接用于备份或迁移） */
export function buildExportJson(records: RepoRecord[], exportedAt: string): string {
  const sorted = [...records].sort((a, b) => a.fullName.localeCompare(b.fullName));
  return JSON.stringify(
    { format: 'stardesk', version: 1, exportedAt, count: sorted.length, records: sorted.map((r) => JSON.parse(serializeRecord(r))) },
    null,
    2,
  );
}
