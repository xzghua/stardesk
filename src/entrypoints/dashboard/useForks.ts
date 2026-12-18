/**
 * 管理页的 Fork 数据：读取令牌、扫描（结果缓存在本地 kv）、重新检查。
 * 公开 Fork 用主令牌；配置了 Fork 令牌时含私有 Fork，并可一键同步上游。
 */
import { useEffect, useState } from 'preact/hooks';
import { kvGet, kvSet } from '@/core/db';
import { scanForks, type ForkScan } from '@/core/forks';
import { getConfig, githubAccount } from '@/core/settings';
import { errMsg } from '@/core/sync';

const SCAN_KEY = 'forkScan';
const MAX_AGE_MS = 24 * 3600_000;

export interface ForkState {
  /** null：还没配置 GitHub 令牌 */
  auth: { token: string; write: boolean; scope: 'public' | 'all' } | null | undefined;
  scan: ForkScan | null;
  progress: { done: number; total: number } | null;
  error: string;
  rescan: () => void;
}

export function useForks(active: boolean): ForkState {
  const [auth, setAuth] = useState<ForkState['auth']>(undefined);
  const [scan, setScan] = useState<ForkScan | null>(null);
  const [progress, setProgress] = useState<ForkState['progress']>(null);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void Promise.all([getConfig(), kvGet<ForkScan>(SCAN_KEY)]).then(([cfg, cached]) => {
      const acc = githubAccount(cfg);
      setAuth(
        acc?.forkToken
          ? { token: acc.forkToken, write: !!acc.forkWrite, scope: 'all' }
          : acc?.token
            ? { token: acc.token, write: false, scope: 'public' }
            : null,
      );
      if (cached) setScan(cached);
      setLoaded(true);
    });
  }, []);

  const run = async () => {
    if (!auth || progress) return;
    setError('');
    setProgress({ done: 0, total: 0 });
    try {
      const s = await scanForks(auth.token, auth.scope, (done, total) => setProgress({ done, total }));
      setScan(s);
      await kvSet(SCAN_KEY, s);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setProgress(null);
    }
  };

  // 切到 Fork 模式时：没扫描过、范围变了、或超过一天，自动检查一次
  useEffect(() => {
    if (!active || !loaded || !auth) return;
    if (!scan || scan.scope !== auth.scope || Date.now() - Date.parse(scan.scannedAt) > MAX_AGE_MS) void run();
  }, [active, loaded, auth]);

  return { auth, scan, progress, error, rescan: () => void run() };
}
