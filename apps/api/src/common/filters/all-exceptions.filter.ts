import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from '@nestjs/common';
import type { ErrorCode, ErrorDetail, ErrorResponse } from '@lvtcg/shared';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError, statusToErrorCode } from '../errors/app-error.js';

interface Normalized {
  status: number;
  code: ErrorCode;
  message: string;
  details?: ErrorDetail[];
  /** 是否属于服务器端问题，需要按 error 级别记日志并带上堆栈 */
  unexpected: boolean;
}

/** body-parser 等 Express 中间件抛出的错误带 status 和 type 字段 */
function isHttpErrorLike(e: unknown): e is { status: number; type?: string; expose?: boolean } {
  return typeof e === 'object' && e !== null && 'status' in e && typeof e.status === 'number';
}

/** body-parser 的错误信息里有解析器内部细节，统一换成固定的提示 */
const BODY_PARSER_MESSAGES: Record<string, string> = {
  'entity.too.large': 'Request body too large',
  'entity.parse.failed': 'Malformed JSON body',
};

function bodyParserMessage(e: unknown): string | undefined {
  return isHttpErrorLike(e) && e.type ? BODY_PARSER_MESSAGES[e.type] : undefined;
}

export function normalizeException(exception: unknown): Normalized {
  if (exception instanceof AppError) {
    return {
      status: exception.status,
      code: exception.code,
      message: exception.message,
      ...(exception.details ? { details: exception.details } : {}),
      unexpected: exception.status >= 500,
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    const message =
      typeof body === 'string'
        ? body
        : typeof body === 'object' && body !== null && 'message' in body
          ? String(body.message)
          : exception.message;
    return {
      status,
      code: statusToErrorCode(status),
      // NestJS 把 body-parser 的错误包装成 HttpException，原始错误放在 cause 里。
      // 路由不存在时 NestJS 默认返回 "Cannot GET /path?query"，会把查询字符串原样回显，这里换成固定提示。
      message:
        status >= 500
          ? 'Internal server error'
          : (bodyParserMessage(exception.cause) ??
            (status === 404 && message.startsWith('Cannot ') ? 'Route not found' : message)),
      unexpected: status >= 500,
    };
  }

  // Prisma 已知错误：把数据库约束冲突翻译成有意义的 4xx，而不是笼统的 500
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    switch (exception.code) {
      case 'P2002': // 唯一约束冲突
        return {
          status: 409,
          code: 'CONFLICT',
          message: 'A record with the same unique value already exists',
          unexpected: false,
        };
      case 'P2025': // 要更新或删除的记录不存在
        return { status: 404, code: 'NOT_FOUND', message: 'Record not found', unexpected: false };
      case 'P2034': // 事务冲突或死锁，客户端可以重试
        return {
          status: 409,
          code: 'CONFLICT',
          message: 'Concurrent update detected, please retry',
          unexpected: false,
        };
      default:
        break;
    }
  }

  // 兜底：没被 NestJS 包装过的 Express 中间件错误
  if (isHttpErrorLike(exception) && exception.status >= 400 && exception.status < 500) {
    return {
      status: exception.status,
      code: statusToErrorCode(exception.status),
      message: bodyParserMessage(exception) ?? 'Bad request',
      unexpected: false,
    };
  }

  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Internal server error',
    unexpected: true,
  };
}

/**
 * 全局异常过滤器：任何异常都转成同一种 JSON 格式：
 *   { "error": { "code", "message", "details"?, "requestId" } }
 *
 * 500 错误绝不把内部信息（堆栈、SQL、Prisma 报错原文）返回给客户端，只记在日志里，
 * 客户端拿 requestId 报障，运维用 requestId 查日志。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(AllExceptionsFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { id?: string }>();
    const res = ctx.getResponse<Response>();
    const n = normalizeException(exception);

    if (n.unexpected) {
      this.logger.error({ err: exception, requestId: req.id }, 'Unhandled exception');
    } else if (!(req as { log?: unknown }).log) {
      // pino-http 在 body-parser 之后才执行，所以在解析请求体时就被拒绝的请求（格式错误、过大）
      // 不会被它记录。这里补一条日志，保证每个被拒绝的请求都能按 requestId 查到。
      this.logger.warn(
        {
          requestId: req.id,
          method: req.method,
          path: req.originalUrl.split('?')[0],
          status: n.status,
          code: n.code,
        },
        'Request rejected before routing',
      );
    }

    const body: ErrorResponse = {
      error: {
        code: n.code,
        message: n.message,
        ...(n.details ? { details: n.details } : {}),
        ...(req.id ? { requestId: String(req.id) } : {}),
      },
    };

    if (res.headersSent) {
      return;
    }
    res.status(n.status).json(body);
  }
}
