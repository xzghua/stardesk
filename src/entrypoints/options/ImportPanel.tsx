import { useState } from 'preact/hooks';
import { send } from '@/core/messages';
import { errMsg, importPlatformStars, type ImportProgress } from '@/core/sync';

/** 导入历史 Star：按钮 + 进度 */
export function ImportPanel({ onDone, platform = 'github', compact }: { onDone?: (p: ImportProgress) => void; platform?: string; compact?: boolean }) {
  const [p, setP] = useState<ImportProgress | null>(null);
  const [error, setError] = useState('');
  const running = !!p && !p.done;

  const run = async () => {
    setError('');
    setP({ page: 0, scanned: 0, added: 0, updated: 0, unstarred: 0, done: false });
    try {
      const r = await importPlatformStars(platform, setP);
      void send({ type: 'SYNC_NOW' });
      void send({ type: 'REFRESH_LIVE' });
      onDone?.(r);
    } catch (e) {
      const m = errMsg(e);
      setP(null);
      setError(
        /403|Resource not accessible/i.test(m)
          ? platform === 'github'
            ? '令牌没有读取 Star 列表的权限：请把 Account permissions → Starring 设为 Read and write 后重试。'
            : '令牌没有读取 Star 列表的权限，请检查令牌的权限范围。'
          : m,
      );
    }
  };

  return (
    <div>
      {p && (
        <>
          <div class="progress">
            <div style={{ width: p.done ? '100%' : `${Math.min(95, 8 + p.page * 12)}%` }} />
          </div>
          <p class="small">
            {p.done ? '✓ 导入完成：' : '正在导入…'} 扫描 {p.scanned} 个 · 新增 {p.added} · 补全 {p.updated}
            {p.unstarred ? ` · 标记已取消 ${p.unstarred}` : ''}
          </p>
        </>
      )}
      {error && <p class="bad small">{error}</p>}
      <button class={`btn${p?.done || compact ? '' : ' primary'}`} disabled={running} onClick={() => void run()}>
        {running ? '导入中…' : p?.done ? '再导入一次' : compact ? '导入 Star' : '开始导入'}
      </button>
    </div>
  );
}
