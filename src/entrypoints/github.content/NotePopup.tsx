import { fmtVersion } from '@/core/format';
import type { Taxonomy } from '@/core/messages';
import type { RepoRecord } from '@/core/model';
import { avatarUrl, langColor } from '@/ui/lang-colors';
import { NoteEditor, type NoteValue } from '@/ui/NoteEditor';

interface Props {
  record: RepoRecord;
  taxonomy: Taxonomy;
  onSave: (v: NoteValue) => Promise<void>;
  onClose: () => void;
}

/** Star 成功后弹出的笔记框。关闭不影响 Star。 */
export function NotePopup({ record, taxonomy, onSave, onClose }: Props) {
  const lang = record.snapshot?.language;
  const ver = fmtVersion(record);
  return (
    <div class="popup">
      <div class="pp-head">
        <img class="avatar" src={avatarUrl(record.fullName)} alt="" />
        <span class="name">{record.fullName}</span>
        <span class="badge ok">✓ 已 Star</span>
        <button class="close-x" type="button" title="关闭（不影响 Star）" onClick={onClose}>
          ×
        </button>
      </div>
      <NoteEditor
        initial={{ note: record.note, category: record.category, tags: record.tags }}
        suggestedNote={record.snapshot?.description}
        taxonomy={taxonomy}
        autoFocus
        cancelLabel="稍后"
        meta={
          lang || ver ? (
            <>
              {lang && <span class="lang-dot" style={{ background: langColor(lang) }} />}
              {[lang, ver].filter(Boolean).join(' · ')}
            </>
          ) : null
        }
        onSave={onSave}
        onCancel={onClose}
      />
    </div>
  );
}
