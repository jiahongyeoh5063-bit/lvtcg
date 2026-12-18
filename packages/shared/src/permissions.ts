/**
 * 权限码和默认角色矩阵，与 docs/ARCHITECTURE.md 第 8 节一致。
 * 后端守卫用这些权限码做检查；前端也用它们决定显示哪些按钮，但只是界面提示，不能代替后端检查。
 * 种子脚本按这里的定义写入 roles / permissions 表。
 */

export const PERMISSIONS = {
  'dashboard.view': 'View dashboard',
  'customers.read': 'View customers',
  'customers.manage': 'Activate/deactivate customers, send password reset',
  'staff.read': 'View staff accounts and roles',
  'staff.manage': 'Create/edit/deactivate staff, assign roles',
  'roles.manage': 'Edit role permissions; manage Super Admin accounts',
  'catalog.read': 'View products and categories',
  'catalog.write': 'Create/edit/delete products, variants, categories, images',
  'catalog.publish': 'Publish/unpublish products',
  'inventory.read': 'View stock levels and movements',
  'inventory.adjust': 'Record stock IN/OUT/ADJUSTMENT, set thresholds',
  'orders.read': 'View orders',
  'orders.note': 'Add internal order notes',
  'receipts.view': 'View payment receipts',
  'orders.payment.review': 'Approve/reject payment receipts',
  'orders.fulfil': 'Move orders through processing/shipped/delivered',
  'orders.cancel.unpaid': 'Cancel orders that are not yet paid',
  'orders.cancel.paid': 'Cancel paid orders (issues credit note)',
  'invoices.read': 'View and download invoices and credit notes',
  'invoices.credit_note': 'Issue credit notes',
  'payments.refund': 'Record refunds',
  'statements.read': 'View/export customer statements',
  'reports.read': 'View/export sales reports',
  'audit.read': 'View audit log',
  'settings.read': 'View system settings',
  'settings.write': 'Change company, tax, invoice, reservation settings and bank accounts',
  'shipping.write': 'Manage shipping zones and rates',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_CODES = [
  'SUPER_ADMIN',
  'ADMIN',
  'FINANCE',
  'WAREHOUSE',
  'CUSTOMER_SERVICE',
] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const ROLE_NAMES: Record<RoleCode, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  FINANCE: 'Finance',
  WAREHOUSE: 'Warehouse',
  CUSTOMER_SERVICE: 'Customer Service',
};

const SA = 'SUPER_ADMIN';
const AD = 'ADMIN';
const FI = 'FINANCE';
const WH = 'WAREHOUSE';
const CS = 'CUSTOMER_SERVICE';

/** 每个权限默认授予哪些角色。Super Admin 永远拥有全部权限。 */
const MATRIX: Record<Permission, readonly RoleCode[]> = {
  'dashboard.view': [SA, AD, FI, WH, CS],
  'customers.read': [SA, AD, FI, CS],
  'customers.manage': [SA, AD, CS],
  'staff.read': [SA, AD],
  'staff.manage': [SA, AD],
  'roles.manage': [SA],
  'catalog.read': [SA, AD, FI, WH, CS],
  'catalog.write': [SA, AD],
  'catalog.publish': [SA, AD],
  'inventory.read': [SA, AD, FI, WH, CS],
  'inventory.adjust': [SA, AD, WH],
  'orders.read': [SA, AD, FI, WH, CS],
  'orders.note': [SA, AD, FI, WH, CS],
  'receipts.view': [SA, AD, FI, CS],
  'orders.payment.review': [SA, AD, FI],
  'orders.fulfil': [SA, AD, WH],
  'orders.cancel.unpaid': [SA, AD, FI, CS],
  'orders.cancel.paid': [SA, AD, FI],
  'invoices.read': [SA, AD, FI, CS],
  'invoices.credit_note': [SA, FI],
  'payments.refund': [SA, FI],
  'statements.read': [SA, AD, FI],
  'reports.read': [SA, AD, FI],
  'audit.read': [SA, AD],
  'settings.read': [SA, AD, FI],
  'settings.write': [SA],
  'shipping.write': [SA, AD],
};

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleCode, Permission[]> = Object.fromEntries(
  ROLE_CODES.map((role) => [
    role,
    role === 'SUPER_ADMIN'
      ? [...ALL_PERMISSIONS]
      : ALL_PERMISSIONS.filter((p) => MATRIX[p].includes(role)),
  ]),
) as Record<RoleCode, Permission[]>;
