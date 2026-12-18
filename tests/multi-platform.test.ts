import { describe, expect, it } from 'vitest';
import { LOCAL_STORE_ID, legacyToConfig, platformId, platformsOfStore, storeForPlatform } from '../src/core/accounts';
import { parseQualifiedName, qualifiedName, recordKey } from '../src/core/model';
import { isRecordFilePath, recordFilePath, repoFilePath } from '../src/core/paths';
import { newRecord, parseRemoteRecord, serializeRecord } from '../src/core/records';
import { findRecord } from '../mcp/src/query';
import { planUpdates } from '../mcp/src/updates';

const NOW = '2026-12-18T00:00:00.000Z';

describe('平台感知的键和路径', () => {
  it('GitHub 保持旧格式，其他平台带前缀', () => {
    expect(recordKey('Vercel/Next.js')).toBe('vercel/next.js');
    expect(recordKey('Vercel/Next.js', 'github')).toBe('vercel/next.js');
    expect(recordKey('dromara/hutool', 'gitee')).toBe('gitee:dromara/hutool');
    expect(recordKey('a/b', 'gitlab@git.company.com')).toBe('gitlab@git.company.com:a/b');
  });

  it('文件路径：GitHub 不变，其他平台放子目录，GitLab 多级组也能放下', () => {
    expect(recordFilePath({ fullName: 'a/b' })).toBe(repoFilePath('a/b'));
    expect(recordFilePath({ fullName: 'a/b', platform: 'gitee' })).toBe('repos/gitee/a__b.json');
    expect(recordFilePath({ fullName: 'grp/sub/proj', platform: 'gitlab@git.company.com' })).toBe(
      'repos/gitlab@git.company.com/grp__sub__proj.json',
    );
    for (const p of ['repos/a__b.json', 'repos/gitee/a__b.json']) expect(isRecordFilePath(p)).toBe(true);
    for (const p of ['README.md', 'repos/x/y/z.json', 'other/a.json']) expect(isRecordFilePath(p)).toBe(false);
  });

  it('序列化：GitHub 记录不写 platform（和旧文件一致），其他平台写', () => {
    const gh = newRecord('a/b', NOW);
    expect(serializeRecord(gh)).not.toContain('"platform"');
    expect(parseRemoteRecord(serializeRecord(gh))?.platform).toBe('github');
    const gitee = newRecord('a/b', NOW, 'gitee');
    expect(serializeRecord(gitee)).toContain('"platform": "gitee"');
    expect(parseRemoteRecord(serializeRecord(gitee))?.platform).toBe('gitee');
  });

  it('带平台前缀的名字可以往返', () => {
    expect(qualifiedName({ fullName: 'a/b', platform: 'github' })).toBe('a/b');
    expect(qualifiedName({ fullName: 'a/b', platform: 'gitee' })).toBe('gitee:a/b');
    expect(parseQualifiedName('gitee:a/b')).toEqual({ platform: 'gitee', fullName: 'a/b' });
    expect(parseQualifiedName('a/b')).toEqual({ platform: 'github', fullName: 'a/b' });
  });
});

describe('账号与存储位置', () => {
  it('旧版设置迁移成 GitHub 账号 + github-main 存储位置', () => {
    const cfg = legacyToConfig({ token: 't', storeOwner: 'me', storeRepo: 'my-stars' });
    expect(cfg.accounts).toHaveLength(1);
    expect(cfg.accounts[0]).toMatchObject({ id: 'github', token: 't', storeId: 'github-main' });
    expect(cfg.stores[0]).toMatchObject({ id: 'github-main', kind: 'github', repo: 'me/my-stars' });
    expect(storeForPlatform(cfg, 'github').id).toBe('github-main');
  });

  it('只有令牌没有仓库 → 只存本机；没有令牌 → 空配置', () => {
    const cfg = legacyToConfig({ token: 't', storeOwner: '', storeRepo: '' });
    expect(cfg.accounts[0]?.storeId).toBe(LOCAL_STORE_ID);
    expect(storeForPlatform(cfg, 'github').id).toBe(LOCAL_STORE_ID);
    expect(legacyToConfig(null).accounts).toHaveLength(0);
  });

  it('多个平台可以映射到同一个存储位置', () => {
    const cfg = legacyToConfig({ token: 't', storeOwner: 'me', storeRepo: 'my-stars' });
    cfg.accounts.push({ id: 'gitee', kind: 'gitee', label: 'Gitee', web: 'https://gitee.com', api: '', token: 'g', storeId: 'github-main' });
    expect(platformsOfStore(cfg, 'github-main').sort()).toEqual(['gitee', 'github']);
    expect(storeForPlatform(cfg, 'gitlab').id).toBe(LOCAL_STORE_ID);
  });

  it('平台 ID：默认地址用类型，自建实例带域名', () => {
    expect(platformId('github', 'https://github.com')).toBe('github');
    expect(platformId('gitlab', 'https://gitlab.com')).toBe('gitlab');
    expect(platformId('gitlab', 'https://Git.Company.com')).toBe('gitlab@git.company.com');
    expect(platformId('gitea', 'https://codeberg.org')).toBe('gitea@codeberg.org');
  });
});

describe('MCP 按平台区分同名仓库', () => {
  const gh = { ...newRecord('a/b', NOW), status: 'starred' as const };
  const gitee = { ...newRecord('a/b', NOW, 'gitee'), status: 'starred' as const };

  it('findRecord 用前缀区分', () => {
    expect(findRecord([gh, gitee], 'a/b')?.platform).toBe('github');
    expect(findRecord([gh, gitee], 'gitee:a/b')?.platform).toBe('gitee');
  });

  it('update_notes 只改指定平台的那一条', () => {
    const plan = planUpdates([gh, gitee], [{ fullName: 'gitee:a/b', note: '国内镜像' }], NOW);
    expect(plan.changed).toHaveLength(1);
    expect(plan.changed[0]).toMatchObject({ platform: 'gitee', note: '国内镜像' });
  });
});
