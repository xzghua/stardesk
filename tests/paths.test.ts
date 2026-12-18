import { describe, expect, it } from 'vitest';
import { fullNameFromFilePath, isForkPage, parseRepoPath, parseStarRequest, repoFilePath } from '../src/core/paths';

describe('parseStarRequest', () => {
  it('识别仓库 star / unstar 请求', () => {
    expect(parseStarRequest('https://github.com/RapidAI/LLM-EXAM/star')).toEqual({
      fullName: 'RapidAI/LLM-EXAM',
      action: 'star',
    });
    expect(parseStarRequest('https://github.com/vuejs/core/unstar')).toEqual({ fullName: 'vuejs/core', action: 'unstar' });
  });

  it('忽略非仓库路径和其他域名', () => {
    expect(parseStarRequest('https://github.com/topics/llm/star')).toBeNull();
    expect(parseStarRequest('https://github.com/orgs/foo/star')).toBeNull();
    expect(parseStarRequest('https://github.com/a/b/c/star')).toBeNull();
    expect(parseStarRequest('https://github.com/a/b/stars')).toBeNull();
    expect(parseStarRequest('https://gist.github.com/a/b/star')).toBeNull();
    expect(parseStarRequest('not a url')).toBeNull();
  });
});

describe('parseRepoPath', () => {
  it('解析仓库页及子页面', () => {
    expect(parseRepoPath('/vuejs/core')?.fullName).toBe('vuejs/core');
    expect(parseRepoPath('/vuejs/core/issues/1')?.rest).toEqual(['issues', '1']);
    expect(parseRepoPath('/a-b/c.d_e')?.fullName).toBe('a-b/c.d_e');
  });
  it('排除保留路径', () => {
    expect(parseRepoPath('/settings/profile')).toBeNull();
    expect(parseRepoPath('/trending/python')).toBeNull();
    expect(parseRepoPath('/vuejs')).toBeNull();
    expect(parseRepoPath('/')).toBeNull();
  });
  it('识别 Fork 页', () => {
    expect(isForkPage('/RapidAI/LLM-EXAM/fork')?.fullName).toBe('RapidAI/LLM-EXAM');
    expect(isForkPage('/RapidAI/LLM-EXAM/forks')).toBeNull();
  });
});

describe('repoFilePath', () => {
  it('双向转换', () => {
    expect(repoFilePath('RapidAI/LLM-EXAM')).toBe('repos/RapidAI__LLM-EXAM.json');
    expect(fullNameFromFilePath('repos/RapidAI__LLM-EXAM.json')).toBe('RapidAI/LLM-EXAM');
    expect(fullNameFromFilePath(repoFilePath('a/b__c'))).toBe('a/b__c');
    expect(fullNameFromFilePath('README.md')).toBeNull();
  });
});
