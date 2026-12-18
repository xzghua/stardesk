import type { RepoRecord } from './model';
import { lastActionAt } from './records';

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fmtVersion(rec: RepoRecord): string {
  const v = rec.snapshot?.version;
  if (!v) return '';
  if (v.tag) return v.tag;
  if (v.sha) return v.sha.slice(0, 7);
  return '';
}

/** 卡片底部的一行元信息，如 "2026-12-17 Star · 当时版本 v1.2 · Python" */
export function fmtMetaLine(rec: RepoRecord): string {
  const parts: string[] = [];
  const starAt = lastActionAt(rec, 'star');
  if (starAt) parts.push(`${fmtDate(starAt)} Star`);
  const forkAt = lastActionAt(rec, 'fork');
  if (forkAt) parts.push(`${fmtDate(forkAt)} Fork`);
  const ver = fmtVersion(rec);
  if (ver) parts.push(`当时版本 ${ver}`);
  if (rec.snapshot?.language) parts.push(rec.snapshot.language);
  return parts.join(' · ');
}
