/** 项目信息（发布、检查更新用） */
export const PROJECT = {
  name: 'StarDesk',
  repo: 'xzghua/stardesk',
  homepage: 'https://github.com/xzghua/stardesk',
  releases: 'https://github.com/xzghua/stardesk/releases',
} as const;

/** 比较版本号（忽略前缀 v），a > b 返回正数 */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => v.replace(/^v/i, '').split(/[.-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : 0));
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export interface ExtUpdate {
  latest: string;
  url: string;
  notes: string;
  publishedAt: string | null;
  checkedAt: string;
}
