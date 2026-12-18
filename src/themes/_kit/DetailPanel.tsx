import { useEffect, useState } from 'preact/hooks';
import { fmtDate, fmtMetaLine } from '@/core/format';
import type { Row } from '@/core/filters';
import { HEALTH_LABEL } from '@/core/insights';
import { send, type Taxonomy } from '@/core/messages';
import { platformLabel, releasesUrl, repoUrl, rowId } from '@/core/model';
import { PlatformBadge } from '@/ui/PlatformBadge';
import { dismissUpdate } from '@/core/sync';
import { avatarUrl } from '@/ui/lang-colors';
import { NoteEditor } from '@/ui/NoteEditor';
import { loadReadme } from './readme';
import { FORK_GROUPS, compareUrl, groupOf, repoSettingsUrl, syncForkPageUrl } from '@/core/forks';
import { GitHubClient } from '@/core/github-api';
import { useDashboard, type DetailTab } from './context';

interface Props {
  row: Row;
  /** 是否显示关闭按钮（抽屉里显示，内嵌面板可以不显示） */
  closable?: boolean;
}

/**
 * 仓库详情：头部信息、Star 开关、新版本 / 健康度 / AI 待确认提示、README 与笔记编辑。
 * 抽屉和主题的内嵌详情面板共用。
 */
export function DetailPanel({ row, closable = true }: Props) {
  const ctx = useDashboard();
  const taxonomy: Taxonomy = ctx.taxonomy;
  const tab: DetailTab = ctx.detail?.tab ?? 'readme';
  const onTab = ctx.setDetailTab;
  const onClose = ctx.closeDetail;
  const confirmUnstar = !!ctx.detail?.confirmUnstar;
  const onConfirmUnstar = ctx.setConfirmUnstar;
  const { rec, update, health, live } = row;
  const [starBusy, setStarBusy] = useState(false);
  const [starError, setStarError] = useState('');
  const starred = rec.status === 'starred';

  const setStar = async (value: boolean) => {
    setStarBusy(true);
    setStarError('');
    try {
      await send({ type: 'SET_STAR', fullName: rec.fullName, platform: rec.platform, starred: value });
      onConfirmUnstar(false);
    } catch (e) {
      setStarError(e instanceof Error ? e.message : String(e));
    } finally {
      setStarBusy(false);
    }
  };
  const [readme, setReadme] = useState<{ name: string; html: string | null; error?: string } | null>(null);

  useEffect(() => {
    const id = rowId(rec);
    if (tab !== 'readme' || readme?.name === id) return;
    setReadme(null);
    loadReadme(rec.fullName, rec.platform, rec.snapshot?.defaultBranch || 'HEAD').then(
      (html) => setReadme({ name: id, html }),
      (e) => setReadme({ name: id, html: null, error: e instanceof Error ? e.message : String(e) }),
    );
  }, [rowId(rec), tab]);

  const desc = rec.snapshot?.description ?? live?.description;

  return (
    <div class="detail">
        <div class="dr-head">
          <img class="avatar lg" src={avatarUrl(rec.fullName, 72, rec.platform)} alt="" />
          <div style="min-width:0">
            <div class="t">
              {rec.platform && rec.platform !== 'github' && <PlatformBadge platform={rec.platform} size={16} />}
              {rec.fullName}
            </div>
            {desc && <div class="d">{desc}</div>}
            <div class="d">{fmtMetaLine(rec)}</div>
          </div>
          <div class="acts">
            {starred ? (
              <button class="btn star-on" disabled={starBusy} title="取消 Star (s)" onClick={() => onConfirmUnstar(true)}>
                ★ 已 Star
              </button>
            ) : (
              <button class="btn" disabled={starBusy} title="Star (s)" onClick={() => void setStar(true)}>
                ☆ {rec.status === 'unstarred' ? '重新 Star' : 'Star'}
              </button>
            )}
            <a class="btn" href={repoUrl(rec)} target="_blank" rel="noopener noreferrer">
              在 {platformLabel(rec.platform)} 打开 ↗
            </a>
            {closable && (
              <button class="btn icon-only" onClick={onClose} title="关闭 (Esc)">
                ✕
              </button>
            )}
          </div>
        </div>

        {row.fork && <ForkBanner row={row} />}

        {confirmUnstar && starred && (
          <div class="dr-banner warn">
            确定取消 Star {rec.fullName}{rec.platform && rec.platform !== 'github' ? `（${platformLabel(rec.platform)}）` : ''}？你的笔记会保留，之后可以随时重新 Star。
            <span class="acts">
              <button class="btn" disabled={starBusy} onClick={() => void setStar(false)}>
                {starBusy ? '处理中…' : '取消 Star'}
              </button>
              <button class="btn ghost" disabled={starBusy} onClick={() => onConfirmUnstar(false)}>
                再想想
              </button>
            </span>
          </div>
        )}
        {starError && <div class="dr-banner warn">⚠️ {starError}</div>}
        {update && (
          <div class="dr-banner good">
            🔔 <b>{update.to}</b> 已发布（你 {rec.snapshot?.source === 'import' ? '导入时' : 'Star 时'}是 {update.from}）
            <span class="acts">
              <a class="link" href={releasesUrl(rec)} target="_blank" rel="noopener noreferrer">
                查看更新日志
              </a>
              <button class="link" onClick={() => void dismissUpdate(rec.fullName, rec.platform)}>
                知道了
              </button>
            </span>
          </div>
        )}
        {health && (
          <div class="dr-banner warn">
            ⚠️ {HEALTH_LABEL[health]}
            {live?.pushedAt && <span class="muted small">最后提交 {fmtDate(live.pushedAt)}</span>}
          </div>
        )}
        {rec.formerNames.length > 0 && (
          <div class="dr-banner">
            🔀 Star 之后改过名：原名 {rec.formerNames.join(' → ')} → {rec.fullName}
          </div>
        )}
        {rec.noteBy === 'agent' && rec.note && (
          <div class="dr-banner" style="background:var(--gsn-accent-soft)">
            🤖 描述由 AI 整理，确认无误后点确认
            <span class="acts">
              <button
                class="link"
                onClick={() => void send({ type: 'SAVE_NOTE', fullName: rec.fullName, platform: rec.platform, note: rec.note, category: rec.category, tags: rec.tags })}
              >
                ✓ 确认
              </button>
              <button class="link" onClick={() => onTab('note')}>
                修改
              </button>
            </span>
          </div>
        )}

        <div class="dr-tabs">
          <span class={tab === 'readme' ? 'on' : ''} onClick={() => onTab('readme')}>
            README
          </span>
          <span class={tab === 'note' ? 'on' : ''} onClick={() => onTab('note')}>
            我的笔记 <kbd>e</kbd>
          </span>
        </div>

        <div class="dr-body">
          {tab === 'note' ? (
            <NoteEditor
              key={rowId(rec) + rec.updatedAt}
              initial={{ note: rec.note, category: rec.category, tags: rec.tags }}
              suggestedNote={desc}
              taxonomy={taxonomy}
              autoFocus
              onSave={async (v) => {
                if (row.fork) await send({ type: 'SAVE_FORK_NOTE', source: rec.fullName, fork: row.fork.fullName, ...v });
                else await send({ type: 'SAVE_NOTE', fullName: rec.fullName, platform: rec.platform, ...v });
                onTab('readme');
              }}
              onCancel={() => onTab('readme')}
            />
          ) : !readme ? (
            <p class="muted">加载 README…</p>
          ) : readme.error ? (
            <p class="muted">
              README 加载失败：
              {(rec.platform ?? 'github') === 'github' && /rate limit|403/i.test(readme.error)
                ? 'GitHub 匿名访问次数用完了。在设置页配置令牌后，每小时可以访问 5000 次。'
                : /Failed to fetch/i.test(readme.error)
                  ? `没有访问 ${platformLabel(rec.platform)} 的权限：请在设置页添加这个平台并授权。`
                  : readme.error}
            </p>
          ) : readme.html === null ? (
            <p class="muted">这个仓库没有 README。</p>
          ) : (
            <div class="markdown-body" dangerouslySetInnerHTML={{ __html: readme.html }} />
          )}
        </div>
    </div>
  );
}

/** Fork 模式：你的 fork 和上游的差异 + 同步 / 对比 / 删除 */
function ForkBanner({ row }: { row: Row }) {
  const f = row.fork!;
  const { forks } = useDashboard();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const total = Math.max(1, (f.ahead ?? 0) + (f.behind ?? 0));
  const group = groupOf(f);

  const syncUpstream = async () => {
    if (!forks.canWrite) {
      window.open(syncForkPageUrl(f), '_blank');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const r = await new GitHubClient(forks.token).mergeUpstream(f.fullName, f.branch);
      setMsg(r.message || '已同步');
      forks.rescan();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(/409/.test(m) ? '有冲突，不能自动同步：请到 GitHub 上处理' : /403|404/.test(m) ? '令牌没有写权限：请到 GitHub 页面上同步' : m);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="fork-panel">
      <div class="fp-head">
        <span>
          ⑂ 你的 fork{' '}
          <a href={`https://github.com/${f.fullName}`} target="_blank" rel="noopener noreferrer">
            {f.fullName}
          </a>
          {f.private && <span class="badge muted">私有</span>}
        </span>
        <span class="muted small">{FORK_GROUPS.find((g) => g.id === group)?.title}</span>
      </div>
      {f.ahead !== null && f.behind !== null ? (
        <div class="fp-ab">
          <div class="bar">
            <span class="ahead" style={{ width: `${(f.ahead / total) * 100}%` }} />
            <span class="behind" style={{ width: `${(f.behind / total) * 100}%` }} />
          </div>
          <div class="lbl">
            <span>领先上游 {f.ahead} 个提交</span>
            <span>落后 {f.behind} 个</span>
          </div>
        </div>
      ) : (
        <p class="muted small">{f.error ? `无法对比：${f.error}` : '上游已删除、改为私有或分支不一致，无法对比'}</p>
      )}
      <div class="row">
        {f.parent && (f.behind ?? 0) > 0 && (
          <button class="btn" disabled={busy} title={forks.canWrite ? '把上游的更新合并到你的 fork' : '在 GitHub 页面上点「Sync fork」'} onClick={() => void syncUpstream()}>
            {busy ? '同步中…' : forks.canWrite ? '同步上游' : '同步上游 ↗'}
          </button>
        )}
        {f.parent && (
          <a class="btn ghost" href={compareUrl(f)} target="_blank" rel="noopener noreferrer">
            对比上游
          </a>
        )}
        {group === 'untouched' && (
          <a class="btn ghost" href={repoSettingsUrl(f)} target="_blank" rel="noopener noreferrer" title="仓库设置页最下面可以删除（插件不会直接删除）">
            去删除 ↗
          </a>
        )}
        {msg && <span class="muted small">{msg}</span>}
      </div>
    </div>
  );
}
