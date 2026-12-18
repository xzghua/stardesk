import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { IconCheck, IconChevron } from './icons';

export interface Option<T extends string> {
  value: T;
  label: string;
  /** 选项前的图标 */
  icon?: ComponentChildren;
  /** 选项下方的说明 */
  hint?: string;
}

interface Props<T extends string> {
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  /** 按钮里显示在当前值之前的图标或文字 */
  prefix?: ComponentChildren;
  title?: string;
  align?: 'left' | 'right';
  /** 菜单宽度 */
  width?: number;
}

/** 自绘下拉框：替代原生 select，支持键盘（↑↓ 选择、Enter 确认、Esc 关闭） */
export function Select<T extends string>({ value, options, onChange, prefix, title, align = 'left', width }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    const onDoc = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const pick = (v: T) => {
    onChange(v);
    setOpen(false);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const o = options[active];
      if (o) pick(o.value);
    }
  };

  return (
    <div class={`sel${open ? ' open' : ''}`} ref={root} onKeyDown={onKey}>
      <button type="button" class="sel-btn" title={title} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {prefix && <span class="sel-prefix">{prefix}</span>}
        {!prefix && current?.icon}
        <span class="sel-label">{current?.label}</span>
        <IconChevron size={14} class="icon sel-chev" />
      </button>
      {open && (
        <div class={`sel-pop ${align}`} role="listbox" style={width ? { width: `${width}px` } : undefined}>
          {options.map((o, i) => (
            <div
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              class={`sel-opt${i === active ? ' active' : ''}${o.value === value ? ' on' : ''}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o.value);
              }}
            >
              {o.icon && <span class="sel-opt-icon">{o.icon}</span>}
              <span class="sel-opt-text">
                <span>{o.label}</span>
                {o.hint && <span class="sel-opt-hint">{o.hint}</span>}
              </span>
              {o.value === value && <IconCheck size={14} class="icon sel-check" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
