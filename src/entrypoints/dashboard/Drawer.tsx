import type { Row } from '@/core/filters';
import { useDashboard } from '@/themes/_kit/context';
import { DetailPanel } from '@/themes/_kit/DetailPanel';

/** 右侧抽屉：默认的详情显示方式 */
export function Drawer({ row }: { row: Row }) {
  const { closeDetail } = useDashboard();
  return (
    <>
      <div class="drawer-mask" onClick={closeDetail} />
      <aside class="drawer">
        <DetailPanel row={row} />
      </aside>
    </>
  );
}
