/**
 * 种子脚本，分两部分：
 *
 * 1. 基础数据（seedReferenceData）：权限、角色、默认设置。生产环境首次部署也要执行。
 *    设计成「只补缺、不覆盖」：已存在的角色权限、已修改过的设置都不会被改回默认值，
 *    所以重复执行是安全的。
 *
 * 2. 演示数据（seedDemoData）：每个角色一个员工账号、一个顾客、商品、库存、运费、银行账户。
 *    只在非生产环境执行。
 *
 * 运行：pnpm db:seed（或 prisma migrate reset 之后自动执行）
 */
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  DEFAULT_ROLE_PERMISSIONS,
  EAST_MALAYSIA_STATES,
  PERMISSIONS,
  ROLE_CODES,
  ROLE_NAMES,
  SETTINGS_SCHEMAS,
  WEST_MALAYSIA_STATES,
  type RoleCode,
  type SettingsKey,
} from '@lvtcg/shared';
import { PASSWORD_MIN_LENGTH, hashPassword } from '../src/common/crypto/password.js';
import { type Prisma, PrismaClient } from '../src/generated/prisma/client.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DIRECT_URL or DATABASE_URL must be set');
}
const isProduction = process.env.NODE_ENV === 'production';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// ───────────────────────────── 基础数据 ─────────────────────────────

const DEFAULT_SETTINGS: { [K in SettingsKey]: unknown } = {
  company: {
    name: 'LVTCG',
    registrationNo: '',
    sstRegistrationNo: '',
    addressLines: [],
    email: 'hello@lvtcg.example',
    phone: '',
  },
  tax: { label: 'SST', rateBps: 1000, applyToShipping: false },
  invoice: { invoicePrefix: 'INV', creditNotePrefix: 'CN', numberPadding: 6, footerNote: '' },
  reservation: { expiryHours: 48, rejectionGraceHours: 24 },
  inventory: { defaultLowStockThreshold: 5 },
  order: { numberPrefix: 'LV' },
};

async function seedReferenceData(): Promise<void> {
  // 权限：以代码中的定义为准，新增的权限会补上，描述变了会更新
  for (const [code, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({
      where: { code },
      create: { code, description },
      update: { description },
    });
  }
  const permissions = await prisma.permission.findMany({ select: { id: true, code: true } });
  const permissionId = new Map(permissions.map((p) => [p.code, p.id]));

  // 角色：只在第一次创建时赋予默认权限，之后 Super Admin 的调整不会被覆盖。
  // 例外：Super Admin 永远拥有全部权限，新增的权限会自动补给它。
  for (const code of ROLE_CODES) {
    const existing = await prisma.role.findUnique({ where: { code } });
    const role =
      existing ??
      (await prisma.role.create({ data: { code, name: ROLE_NAMES[code], isSystem: true } }));
    if (!existing || code === 'SUPER_ADMIN') {
      await prisma.rolePermission.createMany({
        data: DEFAULT_ROLE_PERMISSIONS[code].map((p) => ({
          roleId: role.id,
          permissionId: permissionId.get(p)!,
        })),
        skipDuplicates: true,
      });
    }
  }

  // 设置：只补缺失的 key。写入前用 shared 里的 schema 校验，保证格式正确。
  for (const key of Object.keys(DEFAULT_SETTINGS) as SettingsKey[]) {
    const value = SETTINGS_SCHEMAS[key].parse(DEFAULT_SETTINGS[key]) as Prisma.InputJsonValue;
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: {} });
  }

  console.log(
    `✔ reference data: ${permissions.length} permissions, ${ROLE_CODES.length} roles, settings`,
  );
}

// ───────────────────────────── 演示数据 ─────────────────────────────

const DEMO_STAFF: { email: string; name: string; role: RoleCode }[] = [
  { email: 'superadmin@lvtcg.test', name: 'Demo Super Admin', role: 'SUPER_ADMIN' },
  { email: 'admin@lvtcg.test', name: 'Demo Admin', role: 'ADMIN' },
  { email: 'finance@lvtcg.test', name: 'Demo Finance', role: 'FINANCE' },
  { email: 'warehouse@lvtcg.test', name: 'Demo Warehouse', role: 'WAREHOUSE' },
  { email: 'cs@lvtcg.test', name: 'Demo Customer Service', role: 'CUSTOMER_SERVICE' },
];

interface DemoProduct {
  slug: string;
  name: string;
  category: string;
  description: string;
  options: { name: string; values: string[] }[];
  /** 每个变体：选项值（顺序对应 options）、SKU 后缀、价格（sen）、初始库存 */
  variants: { values: string[]; sku: string; priceSen: number; stock: number }[];
}

const DEMO_CATEGORIES = [
  { slug: 'booster-boxes', name: 'Booster Boxes', sortOrder: 1 },
  { slug: 'booster-packs', name: 'Booster Packs', sortOrder: 2 },
  { slug: 'single-cards', name: 'Single Cards', sortOrder: 3 },
  { slug: 'accessories', name: 'Accessories', sortOrder: 4 },
];

const DEMO_PRODUCTS: DemoProduct[] = [
  {
    slug: 'stellar-tides-booster-box',
    name: 'Stellar Tides Booster Box',
    category: 'booster-boxes',
    description: 'Sealed booster box, 36 packs. Demo product.',
    options: [{ name: 'Language', values: ['EN', 'JP'] }],
    variants: [
      { values: ['EN'], sku: 'STB-BOX-EN', priceSen: 52_900, stock: 12 },
      { values: ['JP'], sku: 'STB-BOX-JP', priceSen: 41_900, stock: 3 },
    ],
  },
  {
    slug: 'ember-crown-booster-pack',
    name: 'Ember Crown Booster Pack',
    category: 'booster-packs',
    description: 'Single booster pack, 10 cards. Demo product.',
    options: [{ name: 'Language', values: ['EN', 'JP'] }],
    variants: [
      { values: ['EN'], sku: 'ECB-PACK-EN', priceSen: 1_890, stock: 200 },
      { values: ['JP'], sku: 'ECB-PACK-JP', priceSen: 1_490, stock: 0 },
    ],
  },
  {
    slug: 'aurora-dragon-holo',
    name: 'Aurora Dragon (Holo Rare)',
    category: 'single-cards',
    description: 'Single card. Condition graded in-house. Demo product.',
    options: [
      { name: 'Language', values: ['EN', 'JP'] },
      { name: 'Condition', values: ['NM', 'LP'] },
    ],
    variants: [
      { values: ['EN', 'NM'], sku: 'ADH-EN-NM', priceSen: 12_000, stock: 2 },
      { values: ['EN', 'LP'], sku: 'ADH-EN-LP', priceSen: 8_500, stock: 1 },
      { values: ['JP', 'NM'], sku: 'ADH-JP-NM', priceSen: 9_800, stock: 4 },
      { values: ['JP', 'LP'], sku: 'ADH-JP-LP', priceSen: 6_500, stock: 0 },
    ],
  },
  {
    slug: 'matte-card-sleeves-100',
    name: 'Matte Card Sleeves (100 pcs)',
    category: 'accessories',
    description: 'Standard size, matte black. Demo product.',
    options: [],
    variants: [{ values: [], sku: 'ACC-SLV-100-BLK', priceSen: 2_500, stock: 80 }],
  },
];

async function seedDemoData(password: string): Promise<void> {
  const passwordHash = await hashPassword(password);

  // 员工：每个角色一个
  for (const s of DEMO_STAFF) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: s.role } });
    const user = await prisma.staffUser.upsert({
      where: { email: s.email },
      create: { email: s.email, name: s.name, passwordHash },
      update: {},
    });
    await prisma.staffUserRole.upsert({
      where: { staffUserId_roleId: { staffUserId: user.id, roleId: role.id } },
      create: { staffUserId: user.id, roleId: role.id },
      update: {},
    });
  }

  // 顾客：已验证邮箱，带一个默认地址
  const customer = await prisma.customer.upsert({
    where: { email: 'customer@lvtcg.test' },
    create: {
      email: 'customer@lvtcg.test',
      name: 'Demo Customer',
      phone: '+60123456789',
      passwordHash,
      emailVerifiedAt: new Date(),
    },
    update: {},
  });
  if ((await prisma.customerAddress.count({ where: { customerId: customer.id } })) === 0) {
    await prisma.customerAddress.create({
      data: {
        customerId: customer.id,
        label: 'Home',
        recipientName: 'Demo Customer',
        phone: '+60123456789',
        line1: '1 Jalan Demo',
        city: 'Petaling Jaya',
        postcode: '47300',
        state: 'SELANGOR',
        isDefault: true,
      },
    });
  }

  // 运费区域
  if ((await prisma.shippingZone.count()) === 0) {
    await prisma.shippingZone.createMany({
      data: [
        {
          name: 'West Malaysia',
          states: [...WEST_MALAYSIA_STATES],
          feeSen: 800,
          freeShippingThresholdSen: 20_000,
          sortOrder: 1,
        },
        {
          name: 'East Malaysia',
          states: [...EAST_MALAYSIA_STATES],
          feeSen: 1_500,
          freeShippingThresholdSen: 30_000,
          sortOrder: 2,
        },
      ],
    });
  }

  // 收款银行账户（假数据）
  if ((await prisma.bankAccount.count()) === 0) {
    await prisma.bankAccount.create({
      data: {
        bankName: 'Demo Bank Berhad',
        accountName: 'LVTCG DEMO SDN BHD',
        accountNumber: '0000-0000-0000',
      },
    });
  }

  // 分类
  const categoryId = new Map<string, string>();
  for (const c of DEMO_CATEGORIES) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      create: c,
      update: {},
    });
    categoryId.set(c.slug, row.id);
  }

  // 商品、选项、变体、库存（已存在的商品跳过）
  const superAdmin = await prisma.staffUser.findUniqueOrThrow({
    where: { email: 'superadmin@lvtcg.test' },
  });
  for (const p of DEMO_PRODUCTS) {
    if (await prisma.product.findUnique({ where: { slug: p.slug } })) continue;
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          slug: p.slug,
          name: p.name,
          description: p.description,
          categoryId: categoryId.get(p.category)!,
          status: 'PUBLISHED',
          publishedAt: new Date(),
        },
      });

      // 选项值 → id，用来把变体和选项值关联起来
      const valueIds: Map<string, string>[] = [];
      for (const [i, opt] of p.options.entries()) {
        const option = await tx.productOption.create({
          data: {
            productId: product.id,
            name: opt.name,
            sortOrder: i,
            values: { create: opt.values.map((value, j) => ({ value, sortOrder: j })) },
          },
          include: { values: true },
        });
        valueIds.push(new Map(option.values.map((v) => [v.value, v.id])));
      }

      for (const [i, v] of p.variants.entries()) {
        const variant = await tx.productVariant.create({
          data: {
            productId: product.id,
            sku: v.sku,
            priceSen: v.priceSen,
            sortOrder: i,
            optionValues: {
              create: v.values.map((value, k) => ({ optionValueId: valueIds[k]!.get(value)! })),
            },
          },
        });
        // 库存从来不直接写：余额和第一笔 IN 流水一起写入，账本从第一天起就能和余额对上
        await tx.inventoryLevel.create({ data: { variantId: variant.id, onHand: v.stock } });
        if (v.stock > 0) {
          await tx.inventoryMovement.create({
            data: {
              variantId: variant.id,
              type: 'IN',
              onHandDelta: v.stock,
              reservedDelta: 0,
              onHandAfter: v.stock,
              reservedAfter: 0,
              reason: 'Opening stock (seed)',
              refType: 'MANUAL',
              actorType: 'STAFF',
              actorStaffId: superAdmin.id,
            },
          });
        }
      }
    });
  }

  console.log(
    `✔ demo data: ${DEMO_STAFF.length} staff, 1 customer, ${DEMO_PRODUCTS.length} products`,
  );
}

async function main(): Promise<void> {
  await seedReferenceData();

  if (isProduction) {
    console.log('NODE_ENV=production: skipping demo data');
    return;
  }

  const password = process.env.SEED_DEFAULT_PASSWORD ?? '';
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new Error(
      `SEED_DEFAULT_PASSWORD must be set in apps/api/.env (at least ${PASSWORD_MIN_LENGTH} characters)`,
    );
  }
  await seedDemoData(password);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
