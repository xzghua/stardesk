import { describe, expect, it } from 'vitest';
import { base64ToUtf8, gitBlobSha, utf8ToBase64 } from '../src/core/encoding';
import { buildReadme } from '../src/core/readme';
import { applyNote, applyStar, applyUnstar } from '../src/core/records';

describe('encoding', () => {
  it('utf8 base64 往返', () => {
    const s = '大模型中文测试题库 ✓ emoji 🚀';
    expect(base64ToUtf8(utf8ToBase64(s))).toBe(s);
  });
  it('gitBlobSha 与 git hash-object 一致', async () => {
    // echo 'hello' | git hash-object --stdin
    expect(await gitBlobSha(new TextEncoder().encode('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
  });
});

describe('buildReadme', () => {
  it('按分类分组，未分类排最后', () => {
    const T = '2026-12-17T03:00:00.000Z';
    const a = applyNote(applyStar(undefined, 'z/ai', T), 'z/ai', { note: '模型\n评测', category: 'AI', tags: ['eval'] }, T);
    const b = applyStar(undefined, 'a/misc', T);
    const c = applyUnstar(applyNote(applyStar(undefined, 'b/fe', T), 'b/fe', { category: '前端' }, T), T);
    const md = buildReadme([b, c, a], T);
    expect(md).toContain('共 3 个项目');
    expect(md.indexOf('## AI')).toBeLessThan(md.indexOf('## 未分类'));
    expect(md.indexOf('## 前端')).toBeLessThan(md.indexOf('## 未分类'));
    expect(md).toContain('- [z/ai](https://github.com/z/ai) — 模型 评测');
    expect(md).toContain('#eval');
    expect(md).toContain('已取消 Star');
  });
});
