import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { RequestContext } from './request-context.js';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    // req.id 由 pino-http 生成（见 logger.module.ts），保证日志和上下文里的 requestId 一致
    const rawId = (req as Request & { id?: unknown }).id;
    const requestId = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId) : '';
    RequestContext.run(
      { requestId, ip: req.ip, userAgent: req.get('user-agent')?.slice(0, 512) },
      next,
    );
  }
}
