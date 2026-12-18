import { useEffect, useState } from 'preact/hooks';
import type { Taxonomy } from '@/core/messages';
import { CategoryPicker } from '@/ui/CategoryPicker';
import type { NoteValue } from '@/ui/NoteEditor';
import { TagInput } from '@/ui/TagInput';

interface Props {
  initial: NoteValue;
  taxonomy: Taxonomy;
  onChange: (v: NoteValue) => void;
}

/** Fork 页面 Description 下方的附加字段，随 Fork 表单一起提交 */
export function ForkFields({ initial, taxonomy, onChange }: Props) {
  const [note, setNote] = useState(initial.note);
  const [category, setCategory] = useState(initial.category);
  const [tags, setTags] = useState(initial.tags);

  useEffect(() => onChange({ note, category, tags }), [note, category, tags]);

  return (
    <div class="fork-box">
      <div class="field-label">
        <span>📌 我的描述（StarDesk）</span>
        <span class="hint">只存到你的笔记仓库，不会写进 GitHub</span>
      </div>
      <textarea
        class="note"
        value={note}
        placeholder="为什么 Fork 这个项目？打算改什么？"
        onInput={(e) => setNote(e.currentTarget.value)}
      />
      <div class="field-label">
        <span>分类</span>
      </div>
      <CategoryPicker value={category} categories={taxonomy.categories} onChange={setCategory} />
      <div class="field-label">
        <span>标签</span>
      </div>
      <TagInput value={tags} suggestions={taxonomy.tags} onChange={setTags} />
    </div>
  );
}
