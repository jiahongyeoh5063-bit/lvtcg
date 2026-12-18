import { Injectable } from '@nestjs/common';
import type { ReadinessResponse } from '@lvtcg/shared';
import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../../common/prisma/prisma.service.js';

const DB_CHECK_TIMEOUT_MS = 5_000;

/**
 * 存活（live）和就绪（ready）分开：
 * - live：进程还在、能响应请求。失败时编排系统（如 Kubernetes）会重启进程。
 * - ready：依赖都可用，可以接流量。失败时只是暂停导流，不重启进程。
 * 数据库短暂不可用不应该导致进程被反复重启，所以数据库只放在 ready 里检查。
 *
 * Redis 和对象存储在接入它们的阶段（第三、第五阶段）再加入检查。
 */
@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(HealthService.name);
  }

  async readiness(): Promise<ReadinessResponse> {
    const database = await this.checkDatabase();
    return { status: database === 'up' ? 'ok' : 'degraded', checks: { database } };
  }

  private async checkDatabase(): Promise<'up' | 'down'> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), DB_CHECK_TIMEOUT_MS);
        }),
      ]);
      return 'up';
    } catch (err) {
      // 只记录错误名称和信息。连接串不会出现在这里，pg 的报错信息里也不包含密码。
      const e = err as Error;
      this.logger.warn({ err: { name: e.name, message: e.message } }, 'Database check failed');
      return 'down';
    } finally {
      clearTimeout(timer);
    }
  }
}
