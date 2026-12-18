import { useState } from 'preact/hooks';
import { fmtDate, fmtVersion } from '@/core/format';
import { HEALTH_LABEL, healthOf, updateInfo, type LiveState } from '@/core/insights';
import type { Taxonomy } from '@/core/messages';
import type { RepoRecord } from '@/core/model';
import { lastActionAt } from '@/core/records';
import { NoteEditor, type NoteValue } from '@/ui/NoteEditor';

interface Props {
  /** 当前页面的仓库 */
  pageFullName: string;
  record: RepoRecord | null;
  live: LiveState | null;
  floating: boolean;
  taxonomy: Taxonomy;
  onSave: (v: NoteValue) => Promise<void>;
  onHide: () => void;
}

/** 项目页上的"我的笔记"卡片 */
export function NoteCard({ pageFullName, record, live, floating, taxonomy, onSave, onHide }: Props) {
  const [editing, setEditing] = useState(false);
  const muted = record?.status === 'unstarred';
  const cls = `card${floating ? ' floating' : ''}${muted && !editing ? ' muted-card' : ''}`;

  const head = (
    <div class="card-head">
      📌 我的笔记
      {record?.noteBy === 'agent' && record.note && !editing && <span class="badge ai">🤖 AI 整理</span>}
      <span class="actions">
        {!editing && (
          <button class="link" type="button" onClick={() => setEditing(true)}>
            {record?.note || record?.category ? '编辑' : '写一句'}
          </button>
        )}
        {floating && (
          <button class="close-x" type="button" title="本页隐藏" onClick={onHide} style="font-size:16px">
            ×
          </button>
        )}
      </span>
    </div>
  );

  if (editing) {
    return (
      <div class={cls}>
        {head}
        <NoteEditor
          initial={{ note: record?.note ?? '', category: record?.category ?? '', tags: record?.tags ?? [] }}
          suggestedNote={record?.snapshot?.description ?? live?.description}
          taxonomy={taxonomy}
          autoFocus
          onSave={async (v) => {
            await onSave(v);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  if (!record) {
    return (
      <div class={cls}>
        {head}
        <p class="card-empty">✎ 已 Star，但还没写描述。补一句，以后就不会忘了它是做什么的。</p>
      </div>
    );
  }

  const upd = updateInfo(record, live ?? undefined);
  const health = healthOf(live ?? undefined);
  const starAt = lastActionAt(record, 'star');
  const ver = fmtVersion(record);
  const isForkPage = record.fullName.toLowerCase() !== pageFullName.toLowerCase();

  return (
    <div class={cls}>
      {head}
      <div class="chips">
        <span class={`chip static${record.category ? ' on' : ''}`}>{record.category ? record.category.replace(/\//g, ' / ') : '未分类'}</span>
        {record.tags.map((t) => (
          <span class="tag" key={t}>
            {t}
          </span>
        ))}
        {muted && <span class="badge muted">已取消 Star</span>}
        {health && <span class="badge warn">{HEALTH_LABEL[health]}</span>}
      </div>
      {record.note ? <div class="card-note">{record.note}</div> : <div class="card-empty">✎ 还没写描述</div>}
      <div class="card-meta">
        {starAt && <span>⭐ {fmtDate(starAt)}</span>}
        {upd ? (
          <span>
            {upd.from} → <span class="update">{upd.to} 有更新</span>
          </span>
        ) : (
          ver && <span>{record.snapshot?.source === 'import' ? '导入时' : '当时'} {ver}</span>
        )}
        {isForkPage && <span>Fork 自 {record.fullName}</span>}
        {!isForkPage && record.forkFullName && <span>已 Fork 到 {record.forkFullName}</span>}
      </div>
      {record.noteBy === 'agent' && record.note && (
        <div class="ai-confirm">
          这段描述由 AI 整理
          <button
            class="link"
            type="button"
            onClick={() => void onSave({ note: record.note, category: record.category, tags: record.tags })}
          >
            ✓ 确认
          </button>
          <button class="link" type="button" style="margin-left:0" onClick={() => setEditing(true)}>
            修改
          </button>
        </div>
      )}
    </div>
  );
}
