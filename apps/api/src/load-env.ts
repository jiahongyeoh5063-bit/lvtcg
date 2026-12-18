import { existsSync } from 'node:fs';

/**
 * 必须是 main.ts 的第一个 import。ESM 按 import 的顺序执行模块，所以其他模块加载时 .env 已经读进来了。
 * 生产环境没有 .env 文件，变量由部署平台注入，这里什么也不做。
 * 不用 dotenv：Node 20.12+ 内置了 process.loadEnvFile。
 */
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}
