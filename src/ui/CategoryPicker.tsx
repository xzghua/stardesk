import { useMemo, useRef, useState } from 'preact/hooks';
import { normalizeCategory } from '@/core/records';

interface Props {
  value: string;
  /** 已有分类（完整路径，如 "公司/阿里"），按使用次数降序 */
  categories: string[];
  onChange: (category: string) => void;
}

const MAX_CHIPS = 10;

/**
 * 多级分类选择：逐层点选。
 *   第 1 行：一级分类        [公司] [AI] [工具] [＋]
 *   第 2 行：所选分类的子分类 公司 › [阿里] [字节] [＋ 子分类]
 *   ……层级不限
 * 「＋」在当前层新建；也可以直接输入完整路径（如 公司/阿里/中间件）。
 */
export function CategoryPicker({ value, categories, onChange }: Props) {
  const [adding, setAdding] = useState<number | null>(null);
  const [text, setText] = useState('');
  const listId = useRef(`gsn-cats-${Math.random().toString(36).slice(2)}`).current;

  // 所有出现过的路径（含父级），以及使用次数（父级累计子级）
  const { children, usage } = useMemo(() => {
    const usage = new Map<string, number>();
    const children = new Map<string, Set<string>>();
    const paths = value ? [...categories, value] : categories;
    paths.forEach((c, i) => {
      const parts = c.split('/');
      for (let d = 0; d < parts.length; d++) {
        const parent = parts.slice(0, d).join('/');
        const self = parts.slice(0, d + 1).join('/');
        if (!children.has(parent)) children.set(parent, new Set());
        children.get(parent)!.add(parts[d]!);
        // 越靠前（越常用）权重越高
        usage.set(self, (usage.get(self) ?? 0) + (categories.length - i + 1));
      }
    });
    return { children, usage };
  }, [categories, value]);

  const parts = value ? value.split('/') : [];
  // 要显示的层：第 0 层永远显示；之后每选中一层，显示它的子层（有子分类或正在新建时）
  const levels: number[] = [0];
  for (let d = 1; d <= parts.length; d++) {
    const prefix = parts.slice(0, d).join('/');
    if ((children.get(prefix)?.size ?? 0) > 0 || adding === d) levels.push(d);
  }

  const optionsAt = (d: number) => {
    const prefix = parts.slice(0, d).join('/');
    const names = [...(children.get(prefix) ?? [])];
    const full = (n: string) => (prefix ? `${prefix}/${n}` : n);
    names.sort((a, b) => (usage.get(full(b)) ?? 0) - (usage.get(full(a)) ?? 0));
    const sel = parts[d];
    const shown = names.slice(0, MAX_CHIPS);
    if (sel && !shown.includes(sel)) shown.unshift(sel);
    return { prefix, shown, more: names.length - shown.length };
  };

  const pick = (d: number, name: string) => {
    const prefix = parts.slice(0, d).join('/');
    const path = prefix ? `${prefix}/${name}` : name;
    // 再次点击已选中的 → 退回到上一级
    onChange(parts[d] === name ? prefix : path);
  };

  const commit = (d: number) => {
    const raw = text.trim();
    setAdding(null);
    setText('');
    if (!raw) return;
    // 含 / 视为完整路径；否则在第 d 层新建
    const prefix = parts.slice(0, d).join('/');
    onChange(normalizeCategory(raw.includes('/') || !prefix ? raw : `${prefix}/${raw}`));
  };

  return (
    <div class="cat-picker">
      {levels.map((d) => {
        const { prefix, shown, more } = optionsAt(d);
        return (
          <div class="cat-level" key={d}>
            {d > 0 && <span class="cat-crumb">{prefix.split('/').pop()} ›</span>}
            <div class="chips">
              {shown.map((n) => (
                <button key={n} type="button" class={`chip${parts[d] === n ? ' on' : ''}`} onClick={() => pick(d, n)}>
                  {n}
                </button>
              ))}
              {more > 0 && adding !== d && (
                <button type="button" class="chip dashed" onClick={() => setAdding(d)} title="输入搜索更多分类">
                  更多 {more}…
                </button>
              )}
              {adding === d ? (
                <input
                  class="text cat-input"
                  list={listId}
                  value={text}
                  autoFocus
                  placeholder={d === 0 ? '新分类，或输入完整路径 公司/阿里' : `在「${prefix.split('/').pop()}」下新建子分类`}
                  onInput={(e) => setText(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.isComposing) {
                      e.preventDefault();
                      e.stopPropagation();
                      commit(d);
                    } else if (e.key === 'Escape') {
                      e.stopPropagation();
                      setAdding(null);
                    }
                  }}
                  onBlur={() => commit(d)}
                />
              ) : (
                <button type="button" class="chip dashed" onClick={() => setAdding(d)}>
                  ＋ {d === 0 ? '新建' : '子分类'}
                </button>
              )}
            </div>
          </div>
        );
      })}
      {value && parts.length > 0 && !levels.includes(parts.length) && adding === null && (
        <div class="cat-level">
          <span class="cat-crumb">{parts[parts.length - 1]} ›</span>
          <div class="chips">
            <button type="button" class="chip dashed" onClick={() => setAdding(parts.length)}>
              ＋ 子分类
            </button>
          </div>
        </div>
      )}
      <datalist id={listId}>
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {value && (
        <div class="cat-current">
          已选：<b>{value.replace(/\//g, ' / ')}</b>
          <button type="button" class="link" onClick={() => onChange('')}>
            清除
          </button>
        </div>
      )}
    </div>
  );
}
