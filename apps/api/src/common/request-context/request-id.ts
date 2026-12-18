import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** 只接受格式安全的外部 request id，防止有人通过请求头往日志里注入换行或伪造内容 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

type WithId = IncomingMessage & { id?: string };

export function resolveRequestId(req: IncomingMessage): string {
  const existing = (req as WithId).id;
  if (existing) return existing;
  const incoming = req.headers['x-request-id'];
  return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
}

/**
 * 在 main.ts 里第一个注册，比 body-parser 更早执行。这样即使请求在解析 JSON 时就失败了
 * （格式错误、请求体过大），错误响应和日志里也有 requestId。pino-http 会沿用这里分配的 ID。
 */
export function requestIdMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const id = resolveRequestId(req);
  (req as WithId).id = id;
  res.setHeader('x-request-id', id);
  next();
}
