import { z } from 'zod';

export const MAX_PAGE_SIZE = 100;

/** 列表接口统一的查询参数。查询字符串的值都是字符串，这里用 coerce 转成数字。 */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const paginationMetaSchema = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
});

export function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), meta: paginationMetaSchema });
}

export interface Paginated<T> {
  data: T[];
  meta: z.infer<typeof paginationMetaSchema>;
}
