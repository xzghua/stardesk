# 管理页主题

一个主题 = **一整个页面的设计**：顶栏放什么、有没有侧栏、列表怎么排、详情在抽屉还是右侧常驻面板。
颜色不归主题管（由「配色」和「明暗」统一控制），数据、筛选、搜索、同步、快捷键、弹层由框架处理。

| 主题 | 文件夹 | 页面结构 |
|---|---|---|
| 🧰 工作台 | `workbench/` | 顶栏 + 侧栏导航 + 卡片墙 / 表格切换，功能最全 |
| 🔘 凹角 | `notch/` | 卡片左上 / 右上角向内凹陷，圆形项目头像嵌在凹槽里 |
| 🧩 磁贴 | `tiles/` | 项目头像嵌在卡片左上角、与卡片融为一体，头像色晕铺在卡片顶部 |
| 📥 收件箱 | `inbox/` | 三栏：导航 / 列表 / 常驻详情，适合逐个整理 |
| 🔦 聚光灯 | `spotlight/` | 大搜索框为中心的极简页，结果单列 |
| 🗂 看板 | `board/` | 整页分类列，可按一级 / 两级分类分列 |
| 🕰 时光轴 | `timeline/` | 年月索引 + 按月时间线 |
| 🖼 画廊 | `gallery/` | 仓库预览图做封面的大卡片瀑布流 |

## 贡献一个新主题

1. 复制 `_template/` 为 `你的主题名/`（小写短横线，不要以 `_` 开头）
2. 改 `index.tsx`：`meta.id` 与文件夹同名；实现 `Component`（整个页面）
3. 样式写在同目录 `style.css`，类名加主题前缀；颜色只用 CSS 变量（`--gsn-accent`、`--gsn-grad`、`--bgColor-default`、`--fgColor-muted`…），这样所有配色、亮色 / 暗色都能用
4. 没有侧栏的主题请放一个 `FilterBar`，保证筛选能力完整
5. 在 `_kit/thumbs.tsx` 里给你的主题加一张缩略示意图（可选，没有就显示图标）
6. `pnpm dev` 打开「我的收藏」，在右上角「外观」里切到你的主题；截亮色 + 暗色各一张图，提交 PR

框架会自动发现 `themes/*/index.tsx`，不需要改其他代码。

## 主题能用什么

```ts
const ctx = useDashboard();
ctx.rows          // 当前要显示的条目（已筛选、排序、分页）
ctx.total / ctx.allRows / ctx.facets   // 总数、全部、分面统计（视图、分类树、标签、语言）
ctx.filter / ctx.setFilter / ctx.clearFilter
ctx.selected / ctx.open(fullName, tab?) / ctx.detail   // 选中、打开详情
ctx.sync / ctx.actions / ctx.appearance / ctx.savedViews
```

积木都在 `_kit`（`import { ... } from '../_kit'`）：

| 类别 | 积木 |
|---|---|
| 页面 | `Brand` `Stats` `SyncState` `ActionButtons` `AppearanceMenu` `ModeSwitch` `ConfigBanner` `EmptyState` `LoadMore` |
| 筛选 | `SearchBox` `FilterBar`（视图 / 多级分类 / 标签 / 语言 / 排序 / 状态，一行下拉） `SortSelect` `StatusSelect` `ActiveFilters` |
| 导航 | `Sidebar` `ViewNav` `SavedViews` `CategoryTree`（多级可折叠） `TagCloud` `LanguageList` |
| 列表 | `CardGrid` `CompactTable` `KanbanBoard` `TimelineList`（也可传 `rows` 只显示一部分） |
| 详情 | `DetailPanel`（README、笔记编辑、Star 开关；`detail: 'inline'` 的主题自己放） |
| 小组件 | `Avatar` `RepoName` `Lang` `CategoryChip` `Tags` `Badges` `Note` `Version` `scrollIfSelected` |

主题定义里的可选项：

- `arrange(rows)`：需要自己的顺序时（看板按分类、时间线按月份）重排，键盘 j/k 跟随
- `paginate: false`：关闭分页（默认每次 120 个）
- `detail: 'inline'`：不用抽屉，主题自己渲染 `<DetailPanel>`（如收件箱）
