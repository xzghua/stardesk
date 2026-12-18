import { DEFAULT_PLATFORM, UNCATEGORIZED, platformLabel, repoUrl, type RepoRecord } from './model';
import { fmtDate, fmtVersion } from './format';
import { lastActionAt } from './records';

/** 生成笔记仓库的 README.md：按分类列出全部项目，在 GitHub 上直接可读 */
export function buildReadme(records: RepoRecord[], generatedAt: string): string {
  const groups = new Map<string, RepoRecord[]>();
  for (const r of records) {
    const cat = r.category || UNCATEGORIZED;
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat)!.push(r);
  }
  const cats = [...groups.keys()].sort((a, b) => {
    if (a === UNCATEGORIZED) return 1;
    if (b === UNCATEGORIZED) return -1;
    return a.localeCompare(b, 'zh-CN');
  });

  const lines: string[] = [
    '# 我的 StarDesk',
    '',
    `> 由「StarDesk」浏览器插件自动生成，请勿手动编辑本文件。共 ${records.length} 个项目 · 更新于 ${fmtDate(generatedAt)}`,
    '',
  ];

  for (const cat of cats) {
    const list = groups.get(cat)!.sort((a, b) => a.fullName.localeCompare(b.fullName));
    lines.push(`## ${cat}（${list.length}）`, '');
    for (const r of list) {
      const note = r.note.replace(/\s*\n\s*/g, ' ').trim();
      const meta: string[] = [];
      const starAt = lastActionAt(r, 'star');
      if (starAt) meta.push(`⭐ ${fmtDate(starAt)}`);
      const ver = fmtVersion(r);
      if (ver) meta.push(ver);
      if (r.tags.length) meta.push(r.tags.map((t) => `#${t}`).join(' '));
      if (r.forkFullName) meta.push(`Fork → ${r.forkFullName}`);
      if (r.note && r.noteBy === 'agent') meta.push('🤖 AI 整理');
      if (r.status === 'unstarred') meta.push('已取消 Star');
      let line = `- [${r.fullName}](${repoUrl(r)})`;
      if (r.platform && r.platform !== DEFAULT_PLATFORM) line += ` \`${platformLabel(r.platform)}\``;
      if (note) line += ` — ${note}`;
      if (meta.length) line += ` <sub>${meta.join(' · ')}</sub>`;
      lines.push(line);
    }
    lines.push('');
  }
  return lines.join('\n');
}
