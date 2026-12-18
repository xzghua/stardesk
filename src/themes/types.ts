/**
 * 管理页主题（整页布局）的契约。
 *
 * 一个主题 = 一种完整的页面设计：顶栏放什么、有没有侧栏、列表怎么排、详情在抽屉还是右侧面板。
 * 数据、筛选、搜索、同步、快捷键、弹层都由框架处理；主题通过 useDashboard() 拿到全部状态和动作，
 * 再用 _kit 里的积木（顶栏、侧栏、分类树、搜索框、卡片墙、表格、看板、时间线、详情面板……）自由组合，
 * 也可以完全自己画。
 *
 * 新增主题：复制 _template 文件夹，改名，实现 Component，提交 PR 即可，框架会自动发现。
 */
import type { ComponentType } from 'preact';
import type { Row } from '@/core/filters';

export interface ThemeMeta {
  /** 与文件夹同名，小写短横线 */
  id: string;
  /** 菜单里显示的名字 */
  name: string;
  /** 一句话说明 */
  description: string;
  /** 菜单图标（一个 emoji） */
  icon: string;
  author?: string;
  /** 菜单中的排序，小的在前 */
  order?: number;
}

export interface Theme {
  meta: ThemeMeta;
  /** 整个页面。通过 useDashboard() 获取数据和动作 */
  Component: ComponentType;
  /** 可选：主题需要自己的顺序时（看板按分类、时间线按月份）重排；键盘 j/k 跟随这个顺序 */
  arrange?: (rows: Row[]) => Row[];
  /** 是否分页（每次 120 个）。默认 true */
  paginate?: boolean;
  /** 详情显示方式：drawer 右侧抽屉（默认）；inline 主题自己用 <DetailPanel> 渲染 */
  detail?: 'drawer' | 'inline';
}

export const defineTheme = (t: Theme): Theme => t;
