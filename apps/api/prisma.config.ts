import { existsSync } from 'node:fs';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 不再自动读取 .env，这里用 Node 内置的 loadEnvFile 加载
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // CLI（migrate、studio）走直连地址：迁移要用 advisory lock，Neon 的连接池（PgBouncer 事务模式）不支持。
    // 应用运行时走池化地址 DATABASE_URL，见 src/common/prisma/prisma.service.ts。
    url: env('DIRECT_URL'),
  },
});
