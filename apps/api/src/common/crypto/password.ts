import { hash, parseOptions, verify } from '@node-rs/argon2';

/**
 * 密码哈希：argon2id，参数取 OWASP Password Storage Cheat Sheet 的推荐值
 * （m=19 MiB, t=2, p=1）。@node-rs/argon2 默认算法就是 argon2id；测试会检查输出以 $argon2id$ 开头。
 *
 * 以后要调高参数，只需修改这里。旧哈希仍然能验证（参数写在哈希字符串里），
 * 用户下次登录成功时，needsRehash() 返回 true，就用新参数重新哈希（第三阶段实现）。
 */
export const PASSWORD_HASH_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export function hashPassword(password: string): Promise<string> {
  return hash(password, PASSWORD_HASH_OPTIONS);
}

/** 哈希格式损坏时返回 false 而不是抛异常，调用方只需要处理「对 / 不对」两种情况 */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export function needsRehash(passwordHash: string): boolean {
  try {
    const current = parseOptions(passwordHash);
    return (
      current.memoryCost < PASSWORD_HASH_OPTIONS.memoryCost ||
      current.timeCost < PASSWORD_HASH_OPTIONS.timeCost
    );
  } catch {
    return true;
  }
}
