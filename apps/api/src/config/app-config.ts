import type { Env } from './env.schema.js';

/**
 * 校验后的类型安全配置。其他模块通过构造函数注入 AppConfig 来读取配置，不能直接读 process.env。
 * 这样所有配置项都集中在 env.schema.ts，一眼就能看到系统依赖哪些环境变量。
 */
export class AppConfig {
  constructor(private readonly env: Env) {}

  get nodeEnv() {
    return this.env.NODE_ENV;
  }
  get isProduction() {
    return this.env.NODE_ENV === 'production';
  }
  get isDevelopment() {
    return this.env.NODE_ENV === 'development';
  }

  get http() {
    return {
      port: this.env.PORT,
      corsOrigins: this.env.CORS_ORIGINS,
      trustProxyHops: this.env.TRUST_PROXY_HOPS,
      swaggerEnabled: this.env.SWAGGER_ENABLED,
    } as const;
  }

  get log() {
    return { level: this.env.LOG_LEVEL } as const;
  }

  get database() {
    return { url: this.env.DATABASE_URL, poolMax: this.env.DATABASE_POOL_MAX } as const;
  }

  get redis() {
    return { url: this.env.REDIS_URL } as const;
  }

  get storage() {
    return {
      endpoint: this.env.S3_ENDPOINT,
      region: this.env.S3_REGION,
      accessKeyId: this.env.S3_ACCESS_KEY_ID,
      secretAccessKey: this.env.S3_SECRET_ACCESS_KEY,
      privateBucket: this.env.S3_PRIVATE_BUCKET,
      publicBucket: this.env.S3_PUBLIC_BUCKET,
    } as const;
  }

  get mail() {
    return { smtpUrl: this.env.SMTP_URL, from: this.env.MAIL_FROM } as const;
  }
}
