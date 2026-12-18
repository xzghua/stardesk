import { describe, expect, it } from 'vitest';
import { compareUrl, groupOf, type ForkInfo } from '../src/core/forks';

const base: ForkInfo = {
  fullName: 'me/proj',
  branch: 'main',
  private: false,
  pushedAt: null,
  parent: { fullName: 'up/proj', branch: 'master', archived: false, stars: 10, description: null },
  ahead: 0,
  behind: 0,
};

describe('Fork 分组', () => {
  it('按领先 / 落后 / 归档分组', () => {
    expect(groupOf({ ...base, ahead: 3, behind: 5 })).toBe('changed');
    expect(groupOf({ ...base, ahead: 0, behind: 5 })).toBe('behind');
    expect(groupOf(base)).toBe('untouched');
    expect(groupOf({ ...base, ahead: 2, parent: { ...base.parent!, archived: true } })).toBe('upstream_archived');
    expect(groupOf({ ...base, parent: null })).toBe('unknown');
    expect(groupOf({ ...base, ahead: null })).toBe('unknown');
  });

  it('对比页：fork 分支...上游分支', () => {
    expect(compareUrl(base)).toBe('https://github.com/me/proj/compare/main...up:master');
  });
});
