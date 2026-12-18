import { platformKind, platformLabel } from '@/core/model';

const STYLE: Record<string, { text: string; bg: string }> = {
  github: { text: 'GH', bg: '#24292f' },
  gitee: { text: '码', bg: '#c71d23' },
  gitlab: { text: 'GL', bg: '#fc6d26' },
  gitea: { text: 'Gt', bg: '#609926' },
  codeberg: { text: 'CB', bg: '#2185d0' },
  local: { text: '💻', bg: '#8b949e' },
};

/** 平台小方块：GH / 码 / GL / Gt / CB */
export function PlatformBadge({ platform, size = 22, title }: { platform: string; size?: number; title?: string }) {
  const key = platform === 'local' ? 'local' : platform.endsWith('@codeberg.org') ? 'codeberg' : platformKind(platform);
  const st = STYLE[key] ?? STYLE.github!;
  return (
    <span
      class="pf-badge"
      title={title ?? (platform === 'local' ? '只存本机' : platformLabel(platform))}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        fontSize: `${Math.round(size * 0.42)}px`,
        background: st.bg,
      }}
    >
      {st.text}
    </span>
  );
}
