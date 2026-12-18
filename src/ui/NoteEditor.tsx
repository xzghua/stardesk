import { useEffect, useRef, useState } from 'preact/hooks';
import type { Taxonomy } from '@/core/messages';
import { CategoryPicker } from './CategoryPicker';
import { TagInput } from './TagInput';

export interface NoteValue {
  note: string;
  category: string;
  tags: string[];
}

interface Props {
  initial: NoteValue;
  /** 仓库简介等建议内容：用户还没输入时自动填入 */
  suggestedNote?: string | null;
  taxonomy: Taxonomy;
  /** 底部左侧的元信息，如 "Go · v3.8.0" */
  meta?: preact.ComponentChildren;
  saveLabel?: string;
  cancelLabel?: string;
  autoFocus?: boolean;
  onSave: (v: NoteValue) => Promise<void>;
  onCancel?: () => void;
}

/** 描述 + 分类 + 标签 编辑器：Star 弹窗、项目页卡片、stars 列表页、管理页共用 */
export function NoteEditor(props: Props) {
  const [note, setNote] = useState(props.initial.note);
  const [category, setCategory] = useState(props.initial.category);
  const [tags, setTags] = useState(props.initial.tags);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (props.autoFocus) setTimeout(() => ref.current?.focus(), 30);
  }, []);

  useEffect(() => {
    if (!dirty && !note && props.suggestedNote) setNote(props.suggestedNote);
  }, [props.suggestedNote]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await props.onSave({ note, category, tags });
    } catch (e) {
      setError(`保存失败：${e instanceof Error ? e.message : String(e)}`);
      setSaving(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void save();
    } else if (e.key === 'Escape' && props.onCancel) {
      e.preventDefault();
      props.onCancel();
    }
  };

  return (
    <div onKeyDown={onKeyDown}>
      <textarea
        ref={ref}
        class="note"
        value={note}
        placeholder="一句话：这是什么？为什么 Star 它？"
        onInput={(e) => {
          setNote(e.currentTarget.value);
          setDirty(true);
        }}
      />
      <div class="field-label">
        <span>分类</span>
        <span class="hint">点选一个，或新建</span>
      </div>
      <CategoryPicker value={category} categories={props.taxonomy.categories} onChange={setCategory} />
      <div class="field-label">
        <span>标签</span>
        <span class="hint">回车添加，可多个</span>
      </div>
      <TagInput value={tags} suggestions={props.taxonomy.tags} onChange={setTags} />
      {error && <div class="error">{error}</div>}
      <div class="editor-foot">
        <span class="meta">
          {props.meta}
          <kbd>⌘</kbd>
          <kbd>↵</kbd>
        </span>
        {props.onCancel && (
          <button class="btn" type="button" onClick={props.onCancel}>
            {props.cancelLabel ?? '取消'}
          </button>
        )}
        <button class="btn primary" type="button" disabled={saving} onClick={() => void save()}>
          {saving ? '保存中…' : (props.saveLabel ?? '保存')}
        </button>
      </div>
    </div>
  );
}
