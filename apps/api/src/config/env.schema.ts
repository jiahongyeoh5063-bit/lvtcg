import { z } from 'zod';

/** 空字符串视为未设置。.env.example 里很多可选变量写成 `KEY=`，读进来是 ''。 */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// URL' });

const csvUrls = z
  .string()
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url({ protocol: /^https?$/ })));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),

    DATABASE_URL: postgresUrl,
    DIRECT_URL: optional(postgresUrl),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

    CORS_ORIGINS: csvUrls.default([]),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    SWAGGER_ENABLED: z.stringbool().default(false),

    REDIS_URL: optional(z.url({ protocol: /^rediss?$/ })),
    S3_ENDPOINT: optional(z.url()),
    S3_REGION: z.string().default('auto'),
    S3_ACCESS_KEY_ID: optional(z.string()),
    S3_SECRET_ACCESS_KEY: optional(z.string()),
    S3_PRIVATE_BUCKET: optional(z.string()),
    S3_PUBLIC_BUCKET: optional(z.string()),
    SMTP_URL: optional(z.url({ protocol: /^smtps?$/ })),
    MAIL_FROM: optional(z.string()),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.SWAGGER_ENABLED) {
        ctx.addIssue({
          code: 'custom',
          path: ['SWAGGER_ENABLED'],
          message: 'must be false in production',
        });
      }
      if (env.CORS_ORIGINS.some((o) => o.startsWith('http://'))) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: 'production origins must use https',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * 校验 process.env。失败时只报告「哪个变量、什么问题」，绝不打印变量的值，因为值可能是密码或密钥。
 */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
