import { Global, Module } from '@nestjs/common';
import { AppConfig } from './app-config.js';
import { parseEnv } from './env.schema.js';

/**
 * 全局模块：应用启动时校验一次环境变量，校验失败就抛错，进程直接退出（fail fast），
 * 避免带着错误配置运行到半路才出问题。
 */
@Global()
@Module({
  providers: [{ provide: AppConfig, useFactory: () => new AppConfig(parseEnv(process.env)) }],
  exports: [AppConfig],
})
export class ConfigModule {}
