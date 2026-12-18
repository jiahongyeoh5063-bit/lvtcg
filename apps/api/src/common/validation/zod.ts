import {
  type ArgumentMetadata,
  Injectable,
  type PipeTransform,
  applyDecorators,
} from '@nestjs/common';
import { ApiBody, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { ErrorDetail } from '@lvtcg/shared';
import { z } from 'zod';
import { AppError } from '../errors/app-error.js';

/**
 * 用 Zod schema 做请求校验，同一份 schema 也给前端表单用（schema 放在 packages/shared）。
 *
 * 用法：
 *   export class CreateFooDto extends createZodDto(createFooSchema) {}
 *   @Post() @ApiZodBody(createFooSchema) create(@Body() dto: CreateFooDto) { ... }
 *
 * 全局的 ZodValidationPipe 看到参数类型上有静态的 `schema`，就用它解析并替换原始输入：
 * 多余的字段会被丢弃（z.object 默认行为），类型也会被转换（如查询字符串转数字）。
 *
 * 为什么不用 nestjs-zod：它目前还不支持 NestJS 12。这里的实现只有几十行，没有额外依赖。
 */

type ZodDtoClass<T extends z.ZodType> = {
  new (): z.output<T>;
  readonly schema: T;
};

export function createZodDto<T extends z.ZodType>(schema: T): ZodDtoClass<T> {
  class ZodDto {
    static readonly schema = schema;
  }
  return ZodDto as unknown as ZodDtoClass<T>;
}

function hasZodSchema(metatype: unknown): metatype is { schema: z.ZodType } {
  return (
    typeof metatype === 'function' &&
    'schema' in metatype &&
    (metatype as { schema: unknown }).schema instanceof z.ZodType
  );
}

export function zodIssuesToDetails(issues: readonly z.core.$ZodIssue[]): ErrorDetail[] {
  return issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type === 'custom' || !hasZodSchema(metadata.metatype)) {
      return value;
    }
    const result = metadata.metatype.schema.safeParse(value);
    if (!result.success) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Request validation failed',
        zodIssuesToDetails(result.error.issues),
      );
    }
    return result.data;
  }
}

// ── Swagger 文档 ────────────────────────────────────────────

type OpenApiSchema = Parameters<typeof ApiBody>[0] extends infer O
  ? O extends { schema?: infer S }
    ? NonNullable<S>
    : never
  : never;

/** Zod 4 内置 toJSONSchema，可以直接输出 OpenAPI 3.0 格式 */
export function toOpenApi(schema: z.ZodType): OpenApiSchema {
  return z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: 'input',
    unrepresentable: 'any',
  }) as OpenApiSchema;
}

export function ApiZodBody(schema: z.ZodType) {
  return ApiBody({ schema: toOpenApi(schema) });
}

export function ApiZodResponse(status: number, schema: z.ZodType, description?: string) {
  return ApiResponse({
    status,
    description: description ?? '',
    schema: z.toJSONSchema(schema, {
      target: 'openapi-3.0',
      io: 'output',
      unrepresentable: 'any',
    }) as OpenApiSchema,
  });
}

/** 把一个 z.object 查询 schema 的每个字段展开成 Swagger 的查询参数 */
export function ApiZodQuery(schema: z.ZodObject) {
  const json = toOpenApi(schema) as { properties?: Record<string, object>; required?: string[] };
  const required = new Set(json.required ?? []);
  return applyDecorators(
    ...Object.entries(json.properties ?? {}).map(([name, prop]) =>
      ApiQuery({ name, required: required.has(name), schema: prop }),
    ),
  );
}
