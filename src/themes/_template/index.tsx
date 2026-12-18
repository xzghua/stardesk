/**
 * 主题模板：复制整个文件夹，改名（文件夹名 = meta.id，不要以 _ 开头），然后改下面的实现。
 *
 * 主题是一整个页面。数据和动作从 useDashboard() 拿；积木（顶栏、侧栏、分类树、搜索框、
 * 卡片墙、表格、看板、时间线、详情面板……）从 ../_kit 导入，也可以完全自己画。
 * 样式写在同目录 style.css，类名加主题前缀，颜色只用 CSS 变量（var(--gsn-accent) 等）。
 */
import { defineTheme } from '../types';
import { Brand, SearchBox, AppearanceMenu, CardGrid, LoadMore, useDashboard } from '../_kit';

function MyTheme() {
  const { total } = useDashboard();
  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '24px' }}>
      <header style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '16px' }}>
        <Brand />
        <SearchBox />
        <AppearanceMenu />
      </header>
      <p class="muted">共 {total} 个</p>
      <CardGrid />
      <LoadMore />
    </div>
  );
}

export default defineTheme({
  meta: { id: 'my-theme', name: '我的主题', description: '一句话介绍这个主题', icon: '🎨', author: 'your-github-id' },
  Component: MyTheme,
});
