# LVTCG

马来西亚集换式卡牌（TCG）网店：顾客网站 + 后台管理系统。顾客通过银行转账付款，上传收据，由财务人工审核。

- 完整架构方案（ERD、订单状态机、API 列表、权限矩阵）：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 当前进度：第二阶段（脚手架、配置、日志、错误处理、数据库 schema、种子数据）

## 架构

```mermaid
flowchart LR
  WEB["apps/web<br/>顾客网站 :5173"] -- "/api 代理" --> API
  ADM["apps/admin<br/>后台管理 :5174"] -- "/api 代理" --> API
  API["apps/api<br/>NestJS :3000"] --> PG[("PostgreSQL<br/>Neon")]
  API -.第三阶段起.-> RD[("Redis")]
  API -.第五阶段起.-> S3[("S3 兼容存储")]
  SH["packages/shared<br/>Zod schema / 枚举 / 权限 / 金额工具"] --- WEB
  SH --- ADM
  SH --- API
```

| 目录              | 内容                                                                      |
| ----------------- | ------------------------------------------------------------------------- |
| `apps/api`        | NestJS 12 后端，Prisma 7 + PostgreSQL                                     |
| `apps/web`        | 顾客网站（React 19 + Vite 8），第七阶段实现界面                           |
| `apps/admin`      | 后台管理（React 19 + Vite 8），第八阶段实现界面                           |
| `packages/shared` | 前后端共用的 Zod schema、枚举、权限码、设置项格式、金额工具               |
| `docker/`         | 本地依赖服务（Postgres、Redis、MinIO、Mailpit），供有 Docker 的开发者使用 |

## 环境要求

- Node.js ≥ 24（开发机使用 26）
- pnpm 10：`npm install -g pnpm@10`
- 一个 PostgreSQL 数据库：Neon（当前使用），或用 `docker/docker-compose.yml` 在本地启动

## 首次设置

```powershell
pnpm install
Copy-Item apps/api/.env.example apps/api/.env   # 然后填写 DATABASE_URL、DIRECT_URL、SEED_DEFAULT_PASSWORD
pnpm --filter @lvtcg/shared build                # 其他包依赖它的编译产物
pnpm db:generate                                 # 生成 Prisma Client
pnpm db:deploy                                   # 执行数据库迁移
pnpm db:seed                                     # 写入基础数据和演示数据
```

### Neon 连接串

Neon 控制台 → 项目 → **Connect**，复制两个连接串：

| 变量           | 用哪个                             | 给谁用                        |
| -------------- | ---------------------------------- | ----------------------------- |
| `DATABASE_URL` | **Pooled**（主机名带 `-pooler`）   | 应用运行时                    |
| `DIRECT_URL`   | **Direct**（主机名不带 `-pooler`） | 迁移、Prisma Studio、种子脚本 |

迁移需要用 advisory lock，Neon 的连接池（PgBouncer 事务模式）不支持，所以迁移必须走直连地址。

## 日常开发

```powershell
pnpm dev          # 同时启动 shared(watch)、api、web、admin
pnpm dev:api      # 只启动 API：http://localhost:3000/api/v1
```

- Swagger 文档：http://localhost:3000/api/docs（需要 `SWAGGER_ENABLED=true`）
- 健康检查：`/api/v1/health/live`（进程存活）、`/api/v1/health/ready`（依赖可用）

### 修改数据库

1. 改 `apps/api/prisma/schema.prisma`
2. `pnpm db:migrate`：生成新的迁移文件并执行（会提示输入迁移名称）
3. 检查生成的 SQL，一起提交到 Git

CHECK 约束、触发器、生成列写在迁移文件末尾的手写 SQL 里（标记为 `[手写]`），Prisma 比对 schema 时不会删除它们。

## 环境变量

完整列表和说明见 [apps/api/.env.example](apps/api/.env.example)。启动时由 [env.schema.ts](apps/api/src/config/env.schema.ts) 校验，缺少或格式错误会直接退出，错误信息只说明是哪个变量出了问题，不会打印变量的值。

| 变量                    | 必填 | 说明                                           |
| ----------------------- | ---- | ---------------------------------------------- |
| `DATABASE_URL`          | ✅   | 运行时数据库连接（池化）                       |
| `DIRECT_URL`            | ✅\* | 迁移用的直连地址（\*运行 Prisma CLI 时必填）   |
| `CORS_ORIGINS`          |      | 允许的前端来源，逗号分隔；生产环境必须是 https |
| `TRUST_PROXY_HOPS`      |      | API 前面反向代理的层数，用于取得真实客户端 IP  |
| `SWAGGER_ENABLED`       |      | 生产环境必须为 false                           |
| `SEED_DEFAULT_PASSWORD` |      | 演示账号的密码（只在开发环境使用）             |

## 测试与代码检查

```powershell
pnpm test          # 单元测试（Vitest）
pnpm typecheck     # 所有包的 TypeScript 类型检查
pnpm lint          # ESLint（带类型信息的规则）
pnpm format:check  # Prettier
```

## 演示账号（执行种子脚本后）

密码都是 `.env` 里的 `SEED_DEFAULT_PASSWORD`。

| 邮箱                    | 角色             |
| ----------------------- | ---------------- |
| `superadmin@lvtcg.test` | Super Admin      |
| `admin@lvtcg.test`      | Admin            |
| `finance@lvtcg.test`    | Finance          |
| `warehouse@lvtcg.test`  | Warehouse        |
| `cs@lvtcg.test`         | Customer Service |
| `customer@lvtcg.test`   | 顾客             |
