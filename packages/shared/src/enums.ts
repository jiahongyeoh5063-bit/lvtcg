/**
 * 与 Prisma schema 中的枚举一一对应。前端不能依赖 Prisma 生成的代码，所以在这里再定义一次；
 * apps/api/src/common/prisma/enum-parity.ts 在编译期检查两边是否一致，有任何不同都会编译失败。
 */

export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAYMENT_SUBMITTED',
  'PAYMENT_REJECTED',
  'PAID',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ACCOUNT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const PRODUCT_STATUSES = ['DRAFT', 'PUBLISHED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const INVENTORY_MOVEMENT_TYPES = [
  'IN',
  'OUT',
  'ADJUSTMENT',
  'RESERVED',
  'RELEASED',
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const ACTOR_TYPES = ['CUSTOMER', 'GUEST', 'STAFF', 'SYSTEM'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const RECEIPT_STATUSES = ['SUBMITTED', 'APPROVED', 'REJECTED'] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const PAYMENT_TYPES = ['PAYMENT', 'REFUND'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];
