# LVTCG 电商系统 — 架构方案（第一阶段）

> 状态：**第 9 节的问题已全部确认**（2026-12-18）。本阶段不写代码。
> 图表用 Mermaid 绘制，在 VS Code 的 Markdown 预览（Ctrl+Shift+V）或 GitHub 上可以直接显示。
>
> **第二阶段的修订**：数据库改用 Neon（托管 PostgreSQL）；库存流水改为同时记录 `on_hand_delta` 和 `reserved_delta`；
> slug/SKU 改为全局唯一、永不复用（见第 3 节）；健康检查的路径改在 `/api/v1` 前缀下。

---

## 0. 已确认的业务前提

| 项目     | 决定                                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------- |
| 业务     | 马来西亚网店，销售集换式卡牌（TCG）及相关产品                                                                   |
| 商品模型 | **商品 → 多个变体（SKU）**。变体按选项区分，如语言、品相、版本。价格和库存都记在 SKU 上                         |
| 币种     | MYR，金额一律存为**整数 sen**（RM 12.50 存为 `1250`）                                                           |
| 税       | 标价**不含税**，结账时另加 SST。税率存在设置里，以基点（bps）表示，`1000` = 10%。下单时把当时的税率写进订单快照 |
| 运费     | **按地区收固定运费**（如西马、东马），可设满额免运                                                              |
| 游客下单 | **允许**。游客凭邮件里的魔法链接查看订单、上传收据                                                              |
| 规模假设 | 约 5,000 顾客、2,000 商品（约 6,000 SKU）、5–10 名后台员工。单个 PostgreSQL 足够，不需要分库或独立搜索引擎      |

---

## 1. 整体架构

```mermaid
flowchart LR
  subgraph Browser["浏览器"]
    WEB["顾客网站<br/>apps/web (React+Vite)"]
    ADM["后台管理<br/>apps/admin (React+Vite)"]
  end

  subgraph Edge["反向代理 (Nginx/Caddy)"]
    P1["shop.example.my<br/>/ → web 静态文件<br/>/api → API"]
    P2["admin.example.my<br/>/ → admin 静态文件<br/>/api → API"]
  end

  WEB --> P1
  ADM --> P2
  P1 --> API
  P2 --> API

  subgraph Backend["apps/api (NestJS)"]
    API["HTTP 进程<br/>main.ts"]
    WK["Worker 进程<br/>worker.ts<br/>(过期任务 / 发邮件 / 生成 PDF)"]
  end

  API --> PG[("PostgreSQL")]
  WK --> PG
  API --> RD[("Redis<br/>限流 / 队列 / 会话吊销")]
  WK --> RD
  API --> S3[("MinIO / S3<br/>私有桶: 收据、发票<br/>公开桶: 商品图")]
  WK --> S3
  WK --> MAIL["SMTP<br/>(开发环境用 Mailpit)"]
```

**要点**

- **两个前端同源访问 API**：每个前端的域名下都把 `/api` 反向代理到同一个 API 服务。浏览器看到的是同源请求，Cookie 可以设成 host-only，CORS 也基本不会触发。CORS 仍然按白名单严格配置，作为第二道防线。
- **一个代码库，两个进程**：`main.ts` 处理 HTTP，`worker.ts` 运行 BullMQ 队列任务（预留过期、发通知、生成 PDF）。好处是 HTTP 请求不会被慢任务拖住，而且 API 扩容到多实例时定时任务也不会重复执行。
- **API 分两个前缀**：`/api/v1/store/*` 给顾客，`/api/v1/admin/*` 给员工。两边用不同的 Cookie 名、不同的 Cookie Path、不同的 JWT audience，顾客的令牌在后台接口上一律无效。

---

## 2. 目录结构

```text
lvtcg/
├─ apps/
│  ├─ api/                         # NestJS 后端
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma
│  │  │  ├─ migrations/            # 版本化迁移（含手写 SQL：CHECK、触发器、生成列）
│  │  │  └─ seed.ts                # 演示数据 + 每个角色一个账号
│  │  ├─ src/
│  │  │  ├─ main.ts                # HTTP 入口
│  │  │  ├─ worker.ts              # 队列/定时任务入口
│  │  │  ├─ app.module.ts
│  │  │  ├─ config/                # 用 Zod 校验环境变量，启动时校验失败直接退出
│  │  │  ├─ common/
│  │  │  │  ├─ prisma/             # PrismaService、事务工具、行锁辅助函数
│  │  │  │  ├─ logger/             # pino + request-id + 敏感字段脱敏
│  │  │  │  ├─ filters/            # 全局异常过滤器（统一错误格式）
│  │  │  │  ├─ guards/             # 认证守卫、权限守卫、CSRF 守卫
│  │  │  │  ├─ decorators/         # @RequirePermissions、@CurrentActor、@Public
│  │  │  │  ├─ interceptors/
│  │  │  │  ├─ storage/            # S3/MinIO 封装、签名 URL、魔数检测
│  │  │  │  └─ crypto/             # argon2id、令牌哈希、AES-GCM（加密 TOTP 密钥）
│  │  │  └─ modules/
│  │  │     ├─ auth/               # customer-auth、staff-auth、sessions、totp、guest-access
│  │  │     ├─ rbac/
│  │  │     ├─ audit/
│  │  │     ├─ customers/
│  │  │     ├─ staff/
│  │  │     ├─ catalog/            # categories、products、variants、images
│  │  │     ├─ inventory/
│  │  │     ├─ cart/
│  │  │     ├─ shipping/
│  │  │     ├─ checkout/
│  │  │     ├─ orders/             # order-state-machine.ts 在这里
│  │  │     ├─ payments/           # 收据上传、审核、付款/退款记录
│  │  │     ├─ invoices/           # 发票、红字发票（credit note）、编号序列、PDF
│  │  │     ├─ statements/
│  │  │     ├─ reports/
│  │  │     ├─ notifications/      # 发件箱 + 通道接口（Email，以后加 WhatsApp/SMS）
│  │  │     ├─ settings/
│  │  │     ├─ dashboard/
│  │  │     └─ health/
│  │  └─ test/                     # e2e 测试（Testcontainers 起真实 Postgres）
│  ├─ web/                         # 顾客网站
│  │  └─ src/{routes,features,components,lib}
│  └─ admin/                       # 后台管理
│     └─ src/{routes,features,components,lib}
├─ packages/
│  ├─ shared/                      # 前后端共用：Zod schema、枚举、权限码、状态机定义、金额工具
│  ├─ ui/                          # （可选）两个前端共用的 shadcn 组件
│  └─ config/                      # 共享 tsconfig / eslint / prettier
├─ docker/
│  └─ docker-compose.yml           # postgres、redis、minio、mailpit（api 可选进容器）
├─ docs/
├─ .env.example
└─ pnpm-workspace.yaml
```

**每个领域模块的内部结构**（以 orders 为例）：

```text
orders/
├─ orders.module.ts
├─ store-orders.controller.ts     # 顾客端路由：只做参数解析和调用 service
├─ admin-orders.controller.ts     # 后台路由
├─ orders.service.ts              # 业务逻辑、事务编排
├─ orders.repository.ts           # 所有 Prisma 查询，含 SELECT ... FOR UPDATE
├─ order-state-machine.ts         # 纯函数：给定状态和动作，返回结果或拒绝
├─ dto/                           # 由 shared 里的 Zod schema 生成（nestjs-zod）
└─ entities/                      # 领域类型 + Prisma 模型到 API 响应的映射
```

> **设计取舍：DTO 用 Zod 而不是 class-validator。** 同一份 Zod schema 放在 `packages/shared`，前端表单（React Hook Form）和后端校验都用它，再通过 `nestjs-zod` 生成 Swagger 文档。代价是 Swagger 的类型推导偶尔需要手动补注解，但规则只写一份，前后端不会对不上。

---

## 3. 数据库 ERD

**约定**（图中省略）：

- 所有表的主键都是 `id uuid`，并有 `created_at`、`updated_at`。
- 只追加、不修改的表（`inventory_movements`、`order_status_history`、`audit_logs`）没有 `updated_at`，并用数据库触发器禁止 UPDATE/DELETE。
- 需要软删除的表有 `deleted_at`。slug 和 SKU **全局唯一、永不复用**（包括已软删的记录）：要用回旧 SKU 时恢复原记录，历史发票上的 SKU 因此永远指向同一件商品。顾客删除账号时邮箱会被匿名化，所以邮箱也能保持普通唯一约束。（第二阶段修订：原方案用部分唯一索引，但 Prisma 管理不了部分索引，以后执行迁移时可能被误删。）
- 金额字段以 `_sen` 结尾，类型为 `integer`。汇总报表在 SQL 里转成 `bigint` 再求和。

### 3.1 身份与权限

```mermaid
erDiagram
  CUSTOMERS ||--o{ CUSTOMER_ADDRESSES : has
  CUSTOMERS ||--o{ AUTH_SESSIONS : has
  STAFF_USERS ||--o{ AUTH_SESSIONS : has
  AUTH_SESSIONS ||--o{ REFRESH_TOKENS : rotates
  STAFF_USERS ||--o{ STAFF_USER_ROLES : has
  ROLES ||--o{ STAFF_USER_ROLES : assigned
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : in
  STAFF_USERS ||--o{ TOTP_RECOVERY_CODES : has

  CUSTOMERS {
    citext email UK
    text password_hash "argon2id"
    text name
    text phone
    timestamptz email_verified_at
    enum status "ACTIVE|INACTIVE"
    int failed_login_count
    timestamptz locked_until
    timestamptz last_login_at
    timestamptz deleted_at
  }
  CUSTOMER_ADDRESSES {
    uuid customer_id FK
    text label
    text recipient_name
    text phone
    text line1
    text line2
    text city
    text postcode
    enum state "MY 州属"
    bool is_default
  }
  STAFF_USERS {
    citext email UK
    text password_hash
    text name
    enum status "ACTIVE|INACTIVE"
    bytea totp_secret_enc "AES-256-GCM"
    timestamptz totp_enabled_at
    bool must_change_password
    int failed_login_count
    timestamptz locked_until
    timestamptz last_login_at
    timestamptz deleted_at
  }
  ROLES {
    text code UK "SUPER_ADMIN 等"
    text name
    bool is_system
  }
  PERMISSIONS {
    text code UK "orders.payment.review"
    text description
  }
  ROLE_PERMISSIONS {
    uuid role_id FK
    uuid permission_id FK
  }
  STAFF_USER_ROLES {
    uuid staff_user_id FK
    uuid role_id FK
  }
  TOTP_RECOVERY_CODES {
    uuid staff_user_id FK
    text code_hash
    timestamptz used_at
  }
  AUTH_SESSIONS {
    enum subject_type "CUSTOMER|STAFF"
    uuid customer_id FK
    uuid staff_user_id FK
    inet ip
    text user_agent
    timestamptz last_used_at
    timestamptz expires_at
    timestamptz revoked_at
    text revoke_reason "LOGOUT|REUSE_DETECTED|ADMIN|PASSWORD_CHANGED"
  }
  REFRESH_TOKENS {
    uuid session_id FK
    text token_hash UK "SHA-256"
    timestamptz expires_at
    timestamptz used_at
    uuid replaced_by_id
  }
  AUTH_TOKENS {
    enum purpose "EMAIL_VERIFY|PASSWORD_RESET|GUEST_ORDER_ACCESS"
    enum subject_type
    uuid subject_id
    text token_hash UK
    timestamptz expires_at
    timestamptz used_at
  }
```

### 3.2 商品与库存

```mermaid
erDiagram
  CATEGORIES ||--o{ CATEGORIES : parent
  CATEGORIES ||--o{ PRODUCTS : contains
  PRODUCTS ||--o{ PRODUCT_IMAGES : has
  PRODUCTS ||--o{ PRODUCT_OPTIONS : defines
  PRODUCT_OPTIONS ||--o{ PRODUCT_OPTION_VALUES : has
  PRODUCTS ||--|{ PRODUCT_VARIANTS : sells
  PRODUCT_VARIANTS ||--o{ VARIANT_OPTION_VALUES : has
  PRODUCT_OPTION_VALUES ||--o{ VARIANT_OPTION_VALUES : used_by
  PRODUCT_VARIANTS ||--|| INVENTORY_LEVELS : stock
  PRODUCT_VARIANTS ||--o{ INVENTORY_MOVEMENTS : ledger
  PRODUCT_VARIANTS ||--o{ STOCK_RESERVATIONS : reserved

  CATEGORIES {
    uuid parent_id FK "如 Pokemon > 某扩展包"
    text name
    text slug UK
    int sort_order
    bool is_active
    timestamptz deleted_at
  }
  PRODUCTS {
    uuid category_id FK
    text name
    text slug UK
    text description
    enum status "DRAFT|PUBLISHED"
    tsvector search_vector "GIN 索引"
    timestamptz published_at
    timestamptz deleted_at
  }
  PRODUCT_IMAGES {
    uuid product_id FK
    text object_key
    text alt_text
    int sort_order
  }
  PRODUCT_OPTIONS {
    uuid product_id FK
    text name "语言 / 品相 / 版本"
    int sort_order
  }
  PRODUCT_OPTION_VALUES {
    uuid option_id FK
    text value "JP / NM / 1st Edition"
    int sort_order
  }
  PRODUCT_VARIANTS {
    uuid product_id FK
    text sku UK
    int price_sen
    int compare_at_price_sen
    int weight_grams
    bool is_active
    timestamptz deleted_at
  }
  VARIANT_OPTION_VALUES {
    uuid variant_id FK
    uuid option_value_id FK
  }
  INVENTORY_LEVELS {
    uuid variant_id PK
    int on_hand "CHECK >= 0"
    int reserved "CHECK 0..on_hand"
    int low_stock_threshold
  }
  INVENTORY_MOVEMENTS {
    uuid variant_id FK
    enum type "IN|OUT|ADJUSTMENT|RESERVED|RELEASED"
    int on_hand_delta
    int reserved_delta
    int on_hand_after
    int reserved_after
    text reason
    enum ref_type "ORDER|MANUAL|CREDIT_NOTE"
    uuid ref_id
    uuid actor_staff_id FK
  }
  STOCK_RESERVATIONS {
    uuid order_item_id FK
    uuid variant_id FK
    int quantity
    enum status "ACTIVE|COMMITTED|RELEASED"
  }
```

### 3.3 购物车、订单、付款

```mermaid
erDiagram
  CUSTOMERS |o--o| CARTS : owns
  CARTS ||--o{ CART_ITEMS : contains
  PRODUCT_VARIANTS ||--o{ CART_ITEMS : in
  CUSTOMERS |o--o{ ORDERS : places
  SHIPPING_ZONES ||--o{ ORDERS : priced_by
  ORDERS ||--|{ ORDER_ITEMS : contains
  ORDER_ITEMS ||--o| STOCK_RESERVATIONS : holds
  ORDERS ||--o{ ORDER_STATUS_HISTORY : logs
  ORDERS ||--o{ PAYMENT_RECEIPTS : has
  ORDERS ||--o{ PAYMENTS : has
  ORDERS ||--o{ ORDER_NOTES : has

  CARTS {
    uuid customer_id FK "登录用户, UK"
    text anon_token_hash UK "游客, Cookie 对应"
    timestamptz expires_at
  }
  CART_ITEMS {
    uuid cart_id FK
    uuid variant_id FK
    int quantity
  }
  SHIPPING_ZONES {
    text name "西马 / 东马"
    text_array states
    int fee_sen
    int free_shipping_threshold_sen
    bool is_active
  }
  ORDERS {
    text order_number UK "LV-261208-7KQ3M"
    uuid customer_id FK "游客为空"
    citext guest_email
    text contact_name
    text contact_phone
    enum status
    jsonb shipping_address "地址快照"
    uuid shipping_zone_id FK
    int subtotal_sen
    int shipping_sen
    int tax_rate_bps
    int tax_sen
    int total_sen
    char currency "MYR"
    timestamptz reservation_expires_at
    text idempotency_key "防重复提交"
    text courier_name
    text tracking_number
    timestamptz paid_at
    timestamptz shipped_at
    timestamptz delivered_at
    timestamptz cancelled_at
  }
  ORDER_ITEMS {
    uuid order_id FK
    uuid variant_id FK
    text product_name_snapshot
    text variant_label_snapshot
    text sku_snapshot
    int unit_price_sen
    int quantity
    int line_total_sen
  }
  ORDER_STATUS_HISTORY {
    uuid order_id FK
    enum from_status
    enum to_status
    enum actor_type "CUSTOMER|GUEST|STAFF|SYSTEM"
    uuid actor_id
    text note
  }
  PAYMENT_RECEIPTS {
    uuid order_id FK
    text object_key "随机名, 私有桶"
    text mime_type "按魔数检测"
    int size_bytes
    text sha256
    enum status "SUBMITTED|APPROVED|REJECTED"
    text rejection_reason
    uuid reviewed_by_staff_id FK
    timestamptz reviewed_at
  }
  PAYMENTS {
    uuid order_id FK
    uuid receipt_id FK
    enum type "PAYMENT|REFUND"
    int amount_sen
    text bank_reference
    date received_on
    uuid recorded_by_staff_id FK
  }
  ORDER_NOTES {
    uuid order_id FK
    uuid staff_user_id FK
    text body "内部备注, 顾客看不到"
  }
```

### 3.4 账务、设置、审计、通知

```mermaid
erDiagram
  ORDERS ||--o| INVOICES : billed_by
  INVOICES ||--|{ INVOICE_LINES : has
  INVOICES ||--o{ CREDIT_NOTES : corrected_by
  CREDIT_NOTES ||--|{ CREDIT_NOTE_LINES : has
  STAFF_USERS ||--o{ AUDIT_LOGS : performs
  ORDERS ||--o{ NOTIFICATIONS : triggers

  DOCUMENT_SEQUENCES {
    enum doc_type "INVOICE|CREDIT_NOTE"
    int year
    text prefix "INV / CN"
    int last_number
  }
  INVOICES {
    text invoice_number UK "INV-2026-000001"
    uuid order_id FK "UK"
    uuid customer_id FK
    timestamptz issued_at
    jsonb seller_snapshot "公司信息, SST 号"
    jsonb bill_to_snapshot
    int subtotal_sen
    int shipping_sen
    int tax_rate_bps
    int tax_sen
    int total_sen
    text pdf_object_key
  }
  INVOICE_LINES {
    uuid invoice_id FK
    text description
    text sku
    int quantity
    int unit_price_sen
    int line_total_sen
  }
  CREDIT_NOTES {
    text credit_note_number UK "CN-2026-000001"
    uuid invoice_id FK
    text reason
    bool restock
    int subtotal_sen
    int tax_sen
    int total_sen
    uuid issued_by_staff_id FK
    timestamptz issued_at
    text pdf_object_key
  }
  CREDIT_NOTE_LINES {
    uuid credit_note_id FK
    uuid invoice_line_id FK
    int quantity
    int line_total_sen
  }
  SETTINGS {
    text key PK "company / tax / invoice / reservation"
    jsonb value "按 shared 里的 Zod schema 校验"
    uuid updated_by_staff_id FK
  }
  BANK_ACCOUNTS {
    text bank_name
    text account_name
    text account_number
    bool is_active
    int sort_order
  }
  AUDIT_LOGS {
    enum actor_type "STAFF|SYSTEM"
    uuid actor_staff_id FK
    text action "order.payment.approve"
    text entity_type
    uuid entity_id
    jsonb before "已脱敏"
    jsonb after "已脱敏"
    inet ip
    text user_agent
    text request_id
  }
  NOTIFICATIONS {
    enum channel "EMAIL (以后 WHATSAPP|SMS)"
    text template "order.paid 等"
    text recipient
    jsonb payload
    enum status "PENDING|SENT|FAILED"
    int attempts
    text last_error
    uuid related_order_id FK
    timestamptz sent_at
  }
```

---

## 4. 订单状态机

### 4.1 状态图

```mermaid
stateDiagram-v2
  [*] --> PENDING_PAYMENT: 下单（预留库存）

  PENDING_PAYMENT --> PAYMENT_SUBMITTED: 顾客上传收据
  PENDING_PAYMENT --> CANCELLED: 顾客/后台取消（释放库存）
  PENDING_PAYMENT --> EXPIRED: 定时任务（释放库存）

  PAYMENT_SUBMITTED --> PAID: 财务批准（扣减库存、开发票）
  PAYMENT_SUBMITTED --> PAYMENT_REJECTED: 财务驳回（必须填原因）
  PAYMENT_SUBMITTED --> CANCELLED: 后台取消（释放库存）

  PAYMENT_REJECTED --> PAYMENT_SUBMITTED: 顾客重新上传
  PAYMENT_REJECTED --> CANCELLED: 顾客/后台取消（释放库存）
  PAYMENT_REJECTED --> EXPIRED: 定时任务（释放库存）

  PAID --> PROCESSING: 仓库开始备货
  PAID --> CANCELLED: 后台取消（开红字发票、记录退款、回库）
  PROCESSING --> SHIPPED: 填写快递公司和单号
  PROCESSING --> CANCELLED: 后台取消（同上）
  SHIPPED --> DELIVERED: 确认送达

  DELIVERED --> [*]
  CANCELLED --> [*]
  EXPIRED --> [*]
```

> 比需求多了一个 **PAYMENT_REJECTED** 状态。驳回后也可以退回 PENDING_PAYMENT，但单独一个状态更好：时间线上能看到"被驳回过"，顾客端可以显示醒目的驳回原因，后台也能单独筛出"等顾客重传"的订单。

### 4.2 转换规则表

| 从                                | 到                | 触发者           | 所需权限                      | 前置条件                                                 | 副作用（同一个事务内）                                                                        |
| --------------------------------- | ----------------- | ---------------- | ----------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| —                                 | PENDING_PAYMENT   | 顾客/游客        | —                             | 库存足够；价格由服务器重算                               | 每个 SKU 写一条 RESERVED 流水；设置 `reservation_expires_at`                                  |
| PENDING_PAYMENT, PAYMENT_REJECTED | PAYMENT_SUBMITTED | 订单所有者       | —                             | 收据通过魔数检测和大小检查                               | 新收据 SUBMITTED                                                                              |
| PAYMENT_SUBMITTED                 | PAID              | 员工             | `orders.payment.review`       | 收据状态为 SUBMITTED；填写的实收金额必须等于 `total_sen` | 收据→APPROVED；写 PAYMENT 记录；预留→COMMITTED，写 OUT 流水；生成发票编号和发票；排队生成 PDF |
| PAYMENT_SUBMITTED                 | PAYMENT_REJECTED  | 员工             | `orders.payment.review`       | 必须填原因                                               | 收据→REJECTED；剩余预留时间不足 24 小时的，延长到"现在 + 24 小时"                             |
| PENDING_PAYMENT, PAYMENT_REJECTED | CANCELLED         | 订单所有者或员工 | 员工需 `orders.cancel.unpaid` | —                                                        | 写 RELEASED 流水                                                                              |
| PAYMENT_SUBMITTED                 | CANCELLED         | 员工             | `orders.cancel.unpaid`        | 必须填原因                                               | 写 RELEASED 流水                                                                              |
| PENDING_PAYMENT, PAYMENT_REJECTED | EXPIRED           | SYSTEM           | —                             | `now() > reservation_expires_at`                         | 写 RELEASED 流水                                                                              |
| PAID                              | PROCESSING        | 员工             | `orders.fulfil`               | —                                                        | —                                                                                             |
| PAID, PROCESSING                  | CANCELLED         | 员工             | `orders.cancel.paid`          | 必须填原因                                               | 开全额红字发票；记录 REFUND；可选回库（IN 流水）                                              |
| PROCESSING                        | SHIPPED           | 员工             | `orders.fulfil`               | 快递公司和单号必填                                       | —                                                                                             |
| SHIPPED                           | DELIVERED         | 员工             | `orders.fulfil`               | —                                                        | —                                                                                             |

**每一次转换都还会**：写一条 `order_status_history`、写一条 `audit_logs`（员工操作时）、往 `notifications` 发件箱插入一条通知。

### 4.3 实现方式

1. **定义放在 `packages/shared`**：转换表写成一个纯数据对象。后台 UI 读它来决定显示哪些按钮，但这只是界面层面的提示。
2. **服务器强制执行**：`OrdersService.transition(orderId, action, actor, payload)` 在一个事务里：
   - `SELECT ... FROM orders WHERE id = $1 FOR UPDATE` 锁住订单行。这样"财务批准"和"过期任务"同时处理同一张订单时，后到的一方会看到新状态并被拒绝。
   - 调用纯函数 `stateMachine.assertTransition(from, action, actor)`，不合法就抛 `409 INVALID_TRANSITION`。
   - 执行副作用（库存、发票等），写历史、审计和发件箱。
3. **为什么通知用发件箱**：通知行和状态变更在同一个事务里提交，Worker 再读出来发送。事务回滚就不会发出"已付款"的假邮件；邮件服务暂时出错时也不会丢通知，Worker 会重试。加 WhatsApp/SMS 时，只需实现一个新的 `NotificationChannel`。
4. **Prisma 不支持 `FOR UPDATE`**，所以加锁用 `prisma.$queryRaw` 的**标签模板**写法。它会自动参数化，符合"禁止拼接 SQL"的要求。项目里会加一条 ESLint 规则，禁止使用 `$queryRawUnsafe`。

---

## 5. 库存设计

**原则：库存数字不能直接改，只能通过写流水来改变。**

`inventory_levels` 是余额缓存，`inventory_movements` 是账本。两者在同一事务里更新，并且先锁住余额行（`FOR UPDATE`）。

| 业务动作               | 流水类型           | on_hand | reserved | 可售 = on_hand − reserved |
| ---------------------- | ------------------ | ------- | -------- | ------------------------- |
| 进货入库               | IN                 | +q      |          | +q                        |
| 盘点调整（必须填原因） | ADJUSTMENT         | ±q      |          | ±q                        |
| 下单                   | RESERVED           |         | +q       | −q                        |
| 取消 / 过期            | RELEASED           |         | −q       | +q                        |
| 付款批准               | OUT                | −q      | −q       | 不变                      |
| 已付款订单取消并回库   | IN（关联红字发票） | +q      |          | +q                        |

- **防超卖**：下单时按 `variant_id` 排序后依次锁住相关的库存行（固定加锁顺序可避免死锁），检查可售数量够不够，再写 RESERVED。数据库上还有 CHECK 约束（`on_hand >= 0`、`0 <= reserved <= on_hand`）兜底：即使代码有 bug，也不会出现负库存。
- **过期任务**：Worker 每分钟跑一次，用 `FOR UPDATE SKIP LOCKED` 每批取 100 张过期订单。多个 Worker 同时运行也不会重复处理，正在被财务批准的订单会被跳过。
- **低库存提醒**：每个 SKU 有自己的阈值；没设置时用设置里的默认值。

---

## 6. 关键设计决定与取舍

| #   | 决定                                                                            | 理由                                                                                                          | 代价                                                                                                                 |
| --- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | 顾客和员工分开两张表（`customers` / `staff_users`）                             | 认证规则不同（2FA、锁定策略、令牌 audience）；顾客令牌永远碰不到后台                                          | 同一邮箱可以同时是顾客和员工，属于两个独立账号                                                                       |
| 2   | Access token 是 JWT（10 分钟），refresh token 是随机串，只存哈希                | Access token 不用每次查库；refresh token 可以吊销                                                             | 退出后 access token 理论上还能用 10 分钟。解决办法：JWT 里带 `sid`，吊销的会话 ID 放进 Redis，守卫每次查一下（O(1)） |
| 3   | Refresh token 轮换 + 重放检测                                                   | 每次刷新都发新 token，旧的标记为已用。已用的 token 再次出现，说明被盗，**整个会话立即吊销**                   | 网络重试可能误伤。给 10 秒宽限期：宽限期内重放返回同一个新 token                                                     |
| 4   | CSRF：SameSite=Lax/Strict + 双重提交 token                                      | 同源部署下 SameSite 已能挡住大部分攻击；所有写操作再要求带 `X-CSRF-Token` 头                                  | 前端的请求封装需要自动带上这个头（一次性工作）                                                                       |
| 5   | 游客订单用魔法链接                                                              | 游客没有密码。下单后在当前浏览器设一个只能访问该订单的 Cookie；邮件里附单次有效的链接，可以在其他设备找回访问 | 查找订单的接口要严格限流，并且无论订单是否存在都返回同样的结果，防止枚举                                             |
| 6   | 游客购物车也存在服务器                                                          | 价格和库存都由服务器计算；登录时自动合并进账号购物车                                                          | 需要清理过期的匿名购物车（定时任务）                                                                                 |
| 7   | 下单接口要求 `Idempotency-Key`                                                  | 双击或网络重试不会生成两张订单、预留两份库存                                                                  | 前端每次进入结账页生成一个 key                                                                                       |
| 8   | 前端提交 `expectedTotalSen`                                                     | 服务器总是重算总额。如果和顾客看到的不一致（期间改了价），返回 409 让顾客确认，避免"按旧价下单"               | 多一个错误分支要处理                                                                                                 |
| 9   | 发票编号用 `document_sequences` 加行锁，和付款批准在同一事务                    | 保证不跳号：事务回滚时编号也一起回滚。PostgreSQL 的 SEQUENCE 回滚后会留空号，不能用                           | 同一时刻只能开一张发票，以这个规模没有影响                                                                           |
| 10  | 发票不可修改：表上加触发器，禁止 UPDATE/DELETE（`pdf_object_key` 首次写入除外） | 即使代码出错或有人直接改数据库，也改不了已开出的发票。更正只能开红字发票                                      | 测试数据要清理时得先关触发器                                                                                         |
| 11  | 发票 PDF 用 pdfmake（纯 JS），不用无头 Chromium                                 | 镜像小、速度快、输出稳定；内嵌 Noto Sans SC 字体，中文名字也能正常显示                                        | 版式用代码写，不如 HTML 模板灵活                                                                                     |
| 12  | 搜索用 PostgreSQL 全文检索 + `pg_trgm`                                          | 2,000 个商品完全够用；`pg_trgm` 能模糊匹配卡名的拼写错误                                                      | 将来商品数到几十万，需要换 Meilisearch/OpenSearch                                                                    |
| 13  | 审计日志在 service 内、同一事务中记录，不靠拦截器                               | 拦截器拿不到修改前的数据；放进同一事务保证"操作成功就一定有审计"                                              | 每个写操作都要显式调用 `audit.record()`。会加一个测试，检查所有后台写接口都有审计记录                                |
| 14  | 设置存成 key + jsonb，用 shared 里的 Zod schema 校验                            | 加新设置项不用改表；修改历史在审计日志里                                                                      | 数据库层面没有强类型，靠应用层校验                                                                                   |
| 15  | 收据存私有桶、随机文件名，只通过 5 分钟有效的签名 URL 访问                      | 符合需求；下载时带 `Content-Disposition: attachment` 和 `nosniff`                                             | 链接过期后要重新获取（前端自动处理）                                                                                 |

---

## 7. API 端点

所有路径的前缀都是 `/api/v1`，完整的请求和响应定义会在 Swagger（`/api/docs`，只在非生产环境开放）中。

**统一错误格式**：

```json
{ "error": { "code": "INVALID_TRANSITION", "message": "...", "details": [], "requestId": "..." } }
```

**列表接口**：统一使用 `?page=&pageSize=&sort=` 参数，返回 `{ data, meta: { page, pageSize, total } }`。

### 7.1 顾客端 `/store`

| 方法           | 路径                                          | 说明                                                              |
| -------------- | --------------------------------------------- | ----------------------------------------------------------------- |
| GET            | `/store/auth/csrf`                            | 下发 CSRF token                                                   |
| POST           | `/store/auth/register`                        | 注册，发验证邮件                                                  |
| POST           | `/store/auth/verify-email`                    | 提交验证 token                                                    |
| POST           | `/store/auth/resend-verification`             | 重发验证邮件（限流）                                              |
| POST           | `/store/auth/login`                           | 登录（限流、锁定）                                                |
| POST           | `/store/auth/refresh`                         | 轮换 refresh token                                                |
| POST           | `/store/auth/logout`                          | 吊销会话                                                          |
| POST           | `/store/auth/forgot-password`                 | 发重置邮件（无论邮箱是否存在都返回相同结果）                      |
| POST           | `/store/auth/reset-password`                  | 重置密码，并吊销所有会话                                          |
| GET            | `/store/auth/me`                              | 当前用户                                                          |
| GET            | `/store/categories`                           | 分类树                                                            |
| GET            | `/store/products`                             | `q, category, minPrice, maxPrice, inStock, options[], sort, page` |
| GET            | `/store/products/:slug`                       | 详情：图片、变体、可售状态                                        |
| GET            | `/store/shipping/quote?state=`                | 运费预估                                                          |
| GET            | `/store/cart`                                 | 购物车（登录用户或匿名 Cookie）                                   |
| POST           | `/store/cart/items`                           | 加入购物车                                                        |
| PATCH          | `/store/cart/items/:id`                       | 改数量                                                            |
| DELETE         | `/store/cart/items/:id`                       | 移除                                                              |
| POST           | `/store/checkout/quote`                       | 结账预览：小计、运费、税、总额                                    |
| POST           | `/store/checkout`                             | 下单（需 `Idempotency-Key`）                                      |
| GET            | `/store/orders`                               | 我的订单                                                          |
| GET            | `/store/orders/:orderNumber`                  | 订单详情、状态时间线、银行信息                                    |
| POST           | `/store/orders/:orderNumber/receipts`         | 上传或重传收据（multipart，限流）                                 |
| GET            | `/store/orders/:orderNumber/receipts/:id/url` | 获取签名 URL                                                      |
| POST           | `/store/orders/:orderNumber/cancel`           | 取消未付款订单                                                    |
| GET            | `/store/orders/:orderNumber/invoice`          | 获取发票 PDF 的签名 URL                                           |
| POST           | `/store/guest-orders/request-access`          | 输入订单号和邮箱，发送魔法链接（限流）                            |
| POST           | `/store/guest-orders/session`                 | 用魔法链接 token 换取订单访问 Cookie                              |
| GET / PATCH    | `/store/me`                                   | 个人资料                                                          |
| POST           | `/store/me/change-password`                   | 改密码                                                            |
| GET / POST     | `/store/me/addresses`                         | 地址列表 / 新增                                                   |
| PATCH / DELETE | `/store/me/addresses/:id`                     | 修改 / 删除                                                       |
| POST           | `/store/me/addresses/:id/default`             | 设为默认地址                                                      |

> 游客拿到订单访问 Cookie 后，用的是同一组 `/store/orders/:orderNumber/*` 接口；守卫会检查 Cookie 中的订单号和请求的订单号是否一致。

### 7.2 后台 `/admin`

| 方法                  | 路径                                                                  | 权限                                                             |
| --------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------- |
| POST                  | `/admin/auth/login` → `/admin/auth/login/2fa`                         | —                                                                |
| POST                  | `/admin/auth/refresh`, `/admin/auth/logout`                           | —                                                                |
| GET                   | `/admin/auth/me`（含权限列表）                                        | —                                                                |
| POST                  | `/admin/auth/2fa/setup`, `/enable`, `/disable`                        | 本人                                                             |
| POST                  | `/admin/auth/change-password`, `/forgot-password`, `/reset-password`  | 本人 / —                                                         |
| GET                   | `/admin/dashboard/summary`                                            | `dashboard.view`                                                 |
| GET                   | `/admin/customers`, `/admin/customers/:id`                            | `customers.read`                                                 |
| PATCH                 | `/admin/customers/:id/status`                                         | `customers.manage`                                               |
| POST                  | `/admin/customers/:id/password-reset`（发重置邮件）                   | `customers.manage`                                               |
| GET                   | `/admin/staff`, `/admin/staff/:id`                                    | `staff.read`                                                     |
| POST / PATCH          | `/admin/staff`, `/admin/staff/:id`                                    | `staff.manage`                                                   |
| PATCH                 | `/admin/staff/:id/status`                                             | `staff.manage`                                                   |
| PUT                   | `/admin/staff/:id/roles`                                              | `staff.manage`（分配 Super Admin 需 `roles.manage`）             |
| POST                  | `/admin/staff/:id/password-reset`, `/admin/staff/:id/2fa/reset`       | `staff.manage`                                                   |
| GET                   | `/admin/roles`, `/admin/permissions`                                  | `staff.read`                                                     |
| PUT                   | `/admin/roles/:id/permissions`                                        | `roles.manage`                                                   |
| GET                   | `/admin/categories`                                                   | `catalog.read`                                                   |
| POST / PATCH / DELETE | `/admin/categories[/:id]`                                             | `catalog.write`                                                  |
| GET                   | `/admin/products`, `/admin/products/:id`                              | `catalog.read`                                                   |
| POST / PATCH / DELETE | `/admin/products[/:id]`（DELETE 为软删除）                            | `catalog.write`                                                  |
| POST                  | `/admin/products/:id/publish`, `/unpublish`                           | `catalog.publish`                                                |
| POST / PATCH / DELETE | `/admin/products/:id/images[/:imageId]`                               | `catalog.write`                                                  |
| POST / PATCH / DELETE | `/admin/products/:id/variants`, `/admin/variants/:id`                 | `catalog.write`                                                  |
| GET                   | `/admin/inventory`（`?lowStock=true`）                                | `inventory.read`                                                 |
| GET                   | `/admin/inventory/movements?variantId=`                               | `inventory.read`                                                 |
| POST                  | `/admin/inventory/movements`（只允许 IN / OUT / ADJUSTMENT）          | `inventory.adjust`                                               |
| PATCH                 | `/admin/inventory/:variantId/threshold`                               | `inventory.adjust`                                               |
| GET                   | `/admin/orders`, `/admin/orders/:id`, `/admin/orders/:id/history`     | `orders.read`                                                    |
| GET                   | `/admin/orders/:id/receipts/:receiptId/url`                           | `receipts.view`                                                  |
| POST                  | `/admin/orders/:id/payment/approve`, `/payment/reject`                | `orders.payment.review`                                          |
| POST                  | `/admin/orders/:id/processing`, `/ship`, `/deliver`                   | `orders.fulfil`                                                  |
| POST                  | `/admin/orders/:id/cancel`                                            | `orders.cancel.unpaid` 或 `orders.cancel.paid`（按当前状态判断） |
| POST                  | `/admin/orders/:id/notes`                                             | `orders.note`                                                    |
| GET                   | `/admin/invoices`, `/admin/invoices/:id`, `/admin/invoices/:id/pdf`   | `invoices.read`                                                  |
| POST                  | `/admin/invoices/:id/resend`                                          | `invoices.read`                                                  |
| POST                  | `/admin/invoices/:id/credit-notes`                                    | `invoices.credit_note`                                           |
| GET                   | `/admin/credit-notes`, `/admin/credit-notes/:id/pdf`                  | `invoices.read`                                                  |
| POST                  | `/admin/orders/:id/refunds`                                           | `payments.refund`                                                |
| GET                   | `/admin/statements/customers/:id?from&to&format=json\|pdf\|xlsx\|csv` | `statements.read`                                                |
| GET                   | `/admin/reports/sales?from&to&groupBy=day\|product\|category&format=` | `reports.read`                                                   |
| GET                   | `/admin/audit-logs`, `/admin/audit-logs/:id`                          | `audit.read`                                                     |
| GET                   | `/admin/settings`                                                     | `settings.read`                                                  |
| PATCH                 | `/admin/settings/:key`                                                | `settings.write`                                                 |
| CRUD                  | `/admin/bank-accounts`                                                | `settings.write`                                                 |
| CRUD                  | `/admin/shipping-zones`                                               | `shipping.write`                                                 |
| GET                   | `/api/v1/health/live`, `/api/v1/health/ready`                         | 公开（不带敏感信息）                                             |

---

## 8. 权限矩阵（默认值）

✅ = 有权限。角色记录是系统内置的、不能删除，但 Super Admin 可以调整每个角色的权限。所有检查都在后端用 `@RequirePermissions()` 守卫执行。

| 权限码                  | Super Admin | Admin | Finance | Warehouse | Customer Service |
| ----------------------- | :---------: | :---: | :-----: | :-------: | :--------------: |
| `dashboard.view`        |     ✅      |  ✅   |   ✅    |    ✅     |        ✅        |
| `customers.read`        |     ✅      |  ✅   |   ✅    |           |        ✅        |
| `customers.manage`      |     ✅      |  ✅   |         |           |        ✅        |
| `staff.read`            |     ✅      |  ✅   |         |           |                  |
| `staff.manage`          |     ✅      |  ✅   |         |           |                  |
| `roles.manage`          |     ✅      |       |         |           |                  |
| `catalog.read`          |     ✅      |  ✅   |   ✅    |    ✅     |        ✅        |
| `catalog.write`         |     ✅      |  ✅   |         |           |                  |
| `catalog.publish`       |     ✅      |  ✅   |         |           |                  |
| `inventory.read`        |     ✅      |  ✅   |   ✅    |    ✅     |        ✅        |
| `inventory.adjust`      |     ✅      |  ✅   |         |    ✅     |                  |
| `orders.read`           |     ✅      |  ✅   |   ✅    |    ✅     |        ✅        |
| `orders.note`           |     ✅      |  ✅   |   ✅    |    ✅     |        ✅        |
| `receipts.view`         |     ✅      |  ✅   |   ✅    |           |        ✅        |
| `orders.payment.review` |     ✅      |  ✅   |   ✅    |           |                  |
| `orders.fulfil`         |     ✅      |  ✅   |         |    ✅     |                  |
| `orders.cancel.unpaid`  |     ✅      |  ✅   |   ✅    |           |        ✅        |
| `orders.cancel.paid`    |     ✅      |  ✅   |   ✅    |           |                  |
| `invoices.read`         |     ✅      |  ✅   |   ✅    |           |        ✅        |
| `invoices.credit_note`  |     ✅      |       |   ✅    |           |                  |
| `payments.refund`       |     ✅      |       |   ✅    |           |                  |
| `statements.read`       |     ✅      |  ✅   |   ✅    |           |                  |
| `reports.read`          |     ✅      |  ✅   |   ✅    |           |                  |
| `audit.read`            |     ✅      |  ✅   |         |           |                  |
| `settings.read`         |     ✅      |  ✅   |   ✅    |           |                  |
| `settings.write`        |     ✅      |       |         |           |                  |
| `shipping.write`        |     ✅      |  ✅   |         |           |                  |

**额外规则（写在 service 里，不只是靠权限码）**

- 只有 Super Admin 能创建、修改、停用 Super Admin 账号，或给别人分配 Super Admin 角色。
- 员工不能停用自己，也不能修改自己的角色。
- 系统至少要保留一个启用状态的 Super Admin。
- 批准付款需要 `orders.payment.review`。
- 后台导出（报表、对账单）都会记一条审计日志，因为导出属于数据外泄的高风险操作。

---

## 9. 已确认的决定（2026-12-18，全部按建议）

1. **驳回后延长预留**：驳回时如果剩余时间少于 24 小时，延长到"现在 + 24 小时"。时长可在设置中配置（`reservation.rejectionGraceHours`）。
2. **已付款订单取消**（PAID/PROCESSING → CANCELLED）：开全额红字发票，记录一笔退款（钱在系统外转账退回），由员工选择是否回库。**已送达后的退货**这一期不增加状态，只开红字发票加退款记录。
3. **付款金额**：批准时财务必须填写实际收到的金额，且必须**等于**订单总额，否则只能驳回。这一期不支持部分付款。
4. **过期后才付款**：已过期的订单不能恢复，由客服处理退款或让顾客重新下单。
5. **运费的 SST**：做成设置项 `tax.applyToShipping`，默认 `false`。
6. **部署**：顾客网站和后台用同一主域下的两个子域名。具体部署环境（云服务商、后台是否只允许内网访问）在第九阶段再定。
7. **发票语言**：英文版式，内嵌 Noto Sans SC 字体，中文名字可以正常显示。
