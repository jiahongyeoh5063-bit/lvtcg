import type { IncomingMessage, ServerResponse } from 'node:http';
import { Module } from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import { AppConfig } from '../../config/app-config.js';
import { resolveRequestId } from '../request-context/request-id.js';

/**
 * 日志里一律不能出现的字段。pino 在序列化时把这些路径替换成 [REDACTED]。
 * 这是兜底措施：正常情况下代码本来就不应该把这些值传给 logger。
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.passwordHash',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.totpCode',
  '*.totpSecret',
  '*.recoveryCode',
  '*.signedUrl',
  '*.url',
];

@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.log.level,
          // ID 已经由 main.ts 里最先注册的 requestIdMiddleware 分配好，这里直接沿用
          genReqId: (req: IncomingMessage) => resolveRequestId(req),
          // 自定义序列化：不记录请求头，也不记录查询字符串（里面可能带 token）
          serializers: {
            req: (req: { id: string; method: string; url: string }) => ({
              id: req.id,
              method: req.method,
              path: req.url.split('?')[0],
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
          redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
          customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) => {
            if (err || res.statusCode >= 500) return 'error';
            if (res.statusCode >= 400) return 'warn';
            return 'info';
          },
          // 健康检查每隔几秒就会被调用一次，不记日志，免得刷屏
          autoLogging: {
            ignore: (req: IncomingMessage) => req.url?.startsWith('/api/v1/health') ?? false,
          },
          transport: config.isDevelopment
            ? {
                target: 'pino-pretty',
                options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l' },
              }
            : undefined,
        },
      }),
    }),
  ],
})
export class LoggerModule {}
