/** organize_stars 提示词：引导 AI 分批整理还没写描述的 Star */

export const DEFAULT_ORGANIZE_LIMIT = 20;
export const MAX_ORGANIZE_LIMIT = 100;

/** 提示词参数在 MCP 中只能是字符串，这里解析成整数并限制范围 */
export function parseOrganizeLimit(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_ORGANIZE_LIMIT;
  return Math.min(n, MAX_ORGANIZE_LIMIT);
}

export function organizePrompt(limit: number, categoryHint?: string): string {
  const hint = categoryHint?.trim();
  return `请帮我整理 GitHub Star 收藏：为还没有描述的项目补写描述、分类和标签。本次最多整理 ${limit} 个项目。

## 步骤

1. 先调用 \`list_categories\`，了解现有的分类体系和常用标签。
2. 调用 \`search_stars\`，参数 \`needs_note: true, limit: ${limit}\`，取得待整理的项目。${
    hint ? `\n   - 优先整理与「${hint}」相关的项目（可以加上 \`category\` 或 \`query\` 参数筛选），分类也尽量归入「${hint}」体系。` : ''
  }
3. 对每个项目：
   - 调用 \`get_readme\` 阅读 README，并结合结果中的 \`description\`（仓库简介）、\`language\`。
   - 写 1–2 句中文描述：说清楚**这是什么**、**什么场景下会用到它**。客观、具体，不要营销腔，不要照抄简介，不要写"一个强大的……"之类的空话。
   - 选择分类：优先使用已有分类；都不合适时再新建一个简洁的分类，用 \`/\` 表示层级，最多两级（如 \`AI/评测\`、\`前端/组件库\`）。
   - 选 1–3 个简短标签（如 \`CLI\`、\`Rust\`、\`RAG\`），优先复用已有标签。
   - README 读不到或信息不足时，根据简介和 topics 谨慎概括；实在判断不了就跳过该项目，不要编造。
4. 调用 \`update_notes\` 提交，每批不超过 10 个项目。**不要传 \`overwrite: true\`**——用户亲手写的描述和分类必须保留。
   - 结果中 \`skipped\` 列出的字段表示因保护用户内容而没有修改，这是正常的，不要重试覆盖。
5. 全部完成后给我一个简短总结：
   - 整理了哪些项目（项目名 + 一句话描述 + 分类）
   - 新建了哪些分类
   - 跳过了哪些项目及原因

注意：AI 写的描述会在插件里显示为「待确认」，由我本人确认后才算定稿。`;
}
