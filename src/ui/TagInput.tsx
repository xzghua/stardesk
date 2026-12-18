import { useRef, useState } from 'preact/hooks';
import { normalizeTags } from '@/core/records';

interface Props {
  value: string[];
  suggestions: string[];
  onChange: (tags: string[]) => void;
}

/** 标签输入：回车或逗号添加，退格删除最后一个，下方给出常用标签 */
export function TagInput({ value, suggestions, onChange }: Props) {
  const [text, setText] = useState('');
  const listId = useRef(`gsn-tags-${Math.random().toString(36).slice(2)}`).current;

  const add = (raw: string) => {
    const parts = raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange(normalizeTags([...value, ...parts]));
    setText('');
  };

  const unused = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase())).slice(0, 6);

  return (
    <div>
      <div class="tag-input">
        {value.map((t) => (
          <span class="tag" key={t}>
            {t}
            <span class="x" title="移除" onClick={() => onChange(value.filter((v) => v !== t))}>
              ×
            </span>
          </span>
        ))}
        <input
          value={text}
          list={listId}
          placeholder={value.length ? '' : '输入后回车，如 待试用、在用'}
          onInput={(e) => {
            const v = e.currentTarget.value;
            if (/[,，]$/.test(v)) add(v);
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.isComposing && text.trim()) {
              e.preventDefault();
              e.stopPropagation();
              add(text);
            } else if (e.key === 'Backspace' && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => text.trim() && add(text)}
        />
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
      {unused.length > 0 && (
        <div class="chips" style="margin-top:6px">
          {unused.map((s) => (
            <button key={s} type="button" class="chip" onClick={() => onChange(normalizeTags([...value, s]))}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
