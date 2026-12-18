import { z } from 'zod';

/**
 * 系统设置存在 settings 表（key + jsonb）。每个 key 的值格式在这里用 Zod 定义：
 * 后端读写时校验，后台的设置表单也用同一份 schema，规则只写一处。
 */

export const companySettingsSchema = z.object({
  name: z.string().min(1).max(200),
  registrationNo: z.string().max(50).default(''),
  sstRegistrationNo: z.string().max(50).default(''),
  addressLines: z.array(z.string().max(200)).max(5).default([]),
  email: z.email(),
  phone: z.string().max(30).default(''),
});

export const taxSettingsSchema = z.object({
  /** 税名，显示在结账页和发票上 */
  label: z.string().min(1).max(20).default('SST'),
  /** 税率，基点：1000 = 10%。0 表示不收税。 */
  rateBps: z.number().int().min(0).max(10_000),
  /** 运费是否计税（已确认：默认不计） */
  applyToShipping: z.boolean().default(false),
});

export const invoiceSettingsSchema = z.object({
  invoicePrefix: z
    .string()
    .regex(/^[A-Z]{2,6}$/)
    .default('INV'),
  creditNotePrefix: z
    .string()
    .regex(/^[A-Z]{2,6}$/)
    .default('CN'),
  /** 序号位数：6 → INV-2026-000001 */
  numberPadding: z.number().int().min(4).max(10).default(6),
  footerNote: z.string().max(500).default(''),
});

export const reservationSettingsSchema = z.object({
  /** 下单后保留库存多少小时 */
  expiryHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  /** 收据被驳回时，剩余时间不足多少小时就延长到这个时长（已确认） */
  rejectionGraceHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 7),
});

export const inventorySettingsSchema = z.object({
  defaultLowStockThreshold: z.number().int().min(0).max(100_000),
});

export const orderSettingsSchema = z.object({
  /** 订单号前缀：LV → LV-261218-7KQ3M */
  numberPrefix: z
    .string()
    .regex(/^[A-Z]{1,6}$/)
    .default('LV'),
});

export const SETTINGS_SCHEMAS = {
  company: companySettingsSchema,
  tax: taxSettingsSchema,
  invoice: invoiceSettingsSchema,
  reservation: reservationSettingsSchema,
  inventory: inventorySettingsSchema,
  order: orderSettingsSchema,
} as const;

export type SettingsKey = keyof typeof SETTINGS_SCHEMAS;
export type SettingsValue<K extends SettingsKey> = z.output<(typeof SETTINGS_SCHEMAS)[K]>;
export const SETTINGS_KEYS = Object.keys(SETTINGS_SCHEMAS) as SettingsKey[];
