/**
 * 主题可复用的小组件。主题作者优先用这些，保证各主题信息一致。
 */
import { fmtDate, fmtVersion } from '@/core/format';
import type { Row } from '@/core/filters';
import { HEALTH_LABEL } from '@/core/insights';
import { avatarUrl, langColor } from '@/ui/lang-colors';
import { PlatformBadge } from '@/ui/PlatformBadge';

export const fmtStars = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

export function Avatar({ fullName, size = 20, platform }: { fullName: string; size?: number; platform?: string }) {
  return (
    <img
      class="avatar"
      style={{ width: `${size}px`, height: `${size}px` }}
      src={avatarUrl(fullName, size * 2, platform)}
      alt=""
      loading="lazy"
    />
  );
}

/** owner / name，name 加粗；GitHub 以外的平台在前面加一个平台小方块 */
export function RepoName({ fullName, platform }: { fullName: string; platform?: string }) {
  const i = fullName.lastIndexOf('/');
  const owner = fullName.slice(0, i);
  const name = fullName.slice(i + 1);
  return (
    <span class="t-name">
      {platform && platform !== 'github' && <PlatformBadge platform={platform} size={14} />}
      <span class="t-owner">{owner} / </span>
      {name}
    </span>
  );
}

export function Lang({ language }: { language: string | null }) {
  if (!language) return null;
  return (
    <span class="t-lang">
      <span class="lang-dot" style={{ background: langColor(language) }} />
      {language}
    </span>
  );
}

export function CategoryChip({ category }: { category: string }) {
  return <span class={`chip static${category ? ' on' : ''}`}>{category ? category.replace(/\//g, ' / ') : '未分类'}</span>;
}

export function Tags({ tags }: { tags: string[] }) {
  return (
    <>
      {tags.map((t) => (
        <span class="tag" key={t}>
          {t}
        </span>
      ))}
    </>
  );
}

/** 状态徽标：AI 待确认、已取消 Star、健康度 */
export function Badges({ row }: { row: Row }) {
  const { rec, health } = row;
  return (
    <>
      {rec.noteBy === 'agent' && rec.note && <span class="badge ai">🤖 待确认</span>}
      {rec.status === 'unstarred' && <span class="badge muted">已取消 Star</span>}
      {health && <span class="badge warn">{HEALTH_LABEL[health]}</span>}
      {rec.formerNames.length > 0 && (
        <span class="badge muted" title={`原名：${rec.formerNames.join('、')}`}>
          🔀 已改名
        </span>
      )}
    </>
  );
}

/** 我的描述；没写时显示提示 */
export function Note({ row, lines }: { row: Row; lines?: number }) {
  const style = lines ? { WebkitLineClamp: String(lines) } : undefined;
  return row.rec.note ? (
    <div class="t-note" style={style}>
      {row.rec.note}
    </div>
  ) : (
    <div class="t-note empty">✎ 还没写笔记，点开补一句</div>
  );
}

/** 版本：有新版本时显示 v1 → v2 */
export function Version({ row }: { row: Row }) {
  if (row.update)
    return (
      <span class="t-ver">
        {row.update.from} → <span class="update">{row.update.to}</span>
      </span>
    );
  const v = fmtVersion(row.rec);
  return v ? <span class="t-ver">{v}</span> : null;
}

export const starDate = (row: Row) => fmtDate(row.starredAt);

/** 选中项滚动到可见区域 */
export const scrollIfSelected = (selected: boolean) => (el: HTMLElement | null) => {
  if (selected) el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
};
