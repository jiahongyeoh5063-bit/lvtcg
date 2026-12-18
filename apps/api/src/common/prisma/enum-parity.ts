/**
 * 编译期检查：packages/shared 里的枚举必须和 Prisma schema 里的枚举完全一致。
 * 任何一边增加、删除或改名了一个值，`tsc` 就会在这里报错。这个文件在运行时什么都不做。
 */
import type * as Shared from '@lvtcg/shared';
import type * as Db from '../../generated/prisma/enums.js';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

export type EnumParityChecks = [
  Assert<Same<Shared.OrderStatus, Db.OrderStatus>>,
  Assert<Same<Shared.AccountStatus, Db.AccountStatus>>,
  Assert<Same<Shared.ProductStatus, Db.ProductStatus>>,
  Assert<Same<Shared.InventoryMovementType, Db.InventoryMovementType>>,
  Assert<Same<Shared.ActorType, Db.ActorType>>,
  Assert<Same<Shared.ReceiptStatus, Db.ReceiptStatus>>,
  Assert<Same<Shared.PaymentType, Db.PaymentType>>,
  Assert<Same<Shared.MyState, Db.MyState>>,
];
