import './load-env.js';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { requestIdMiddleware } from './common/request-context/request-id.js';
import { AppConfig } from './config/app-config.js';

export const API_PREFIX = 'api/v1';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    // 默认的 body-parser 关掉，下面自己配置大小上限
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));

  const config = app.get(AppConfig);

  // 反向代理后面要信任 X-Forwarded-For，否则 req.ip 拿到的是代理的 IP，
  // 限流和审计日志都会失效。只信任指定的层数，防止客户端伪造这个请求头。
  app.set('trust proxy', config.http.trustProxyHops);
  app.disable('x-powered-by');

  // 中间件按注册顺序执行。请求 ID 和安全头必须放在最前面，
  // 这样连请求体解析失败返回的 400/413 也带有 requestId 和安全头。
  app.use(requestIdMiddleware);
  app.use(
    helmet({
      // 这是纯 JSON API，不返回 HTML，所以 CSP 用最严格的设置，并且不合并 helmet 的默认指令。
      // Swagger UI 页面需要加载脚本，只在非生产环境开放，单独放宽（见下方）。
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: config.isProduction ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );

  app.enableCors({
    origin: config.http.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });

  // JSON 请求体上限 100 KB。文件上传走单独的 multipart 接口，有各自的上限。
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: false });
  app.use(cookieParser());

  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();

  if (config.http.swaggerEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('LVTCG API')
        .setDescription('Customer store (/store) and admin portal (/admin) API')
        .setVersion('1.0')
        .build(),
    );
    app.use(
      '/api/docs',
      (_req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
        );
        next();
      },
    );
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(config.http.port);
  app.get(Logger).log(`API listening on http://localhost:${config.http.port}/${API_PREFIX}`);
}

bootstrap().catch((err: unknown) => {
  // 这时 logger 可能还没初始化（例如环境变量校验失败），直接输出到 stderr
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
