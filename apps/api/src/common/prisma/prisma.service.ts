import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../../config/app-config.js';
import { PrismaClient } from '../../generated/prisma/client.js';

/**
 * Prisma 7 通过 driver adapter 连接数据库：这里用 node-postgres（pg）连接池。
 *
 * 为什么选 adapter-pg 而不是 adapter-neon：
 * - 它走标准 TCP 协议，换成任何 PostgreSQL（Docker、RDS、自建）都不用改代码。
 * - 交互式事务和 SELECT ... FOR UPDATE 在 Neon 的池化地址（PgBouncer 事务模式）上也能正常工作：
 *   一个事务从开始到提交都占用同一条连接。
 *
 * 启动时不主动连接数据库：第一次查询时才建立连接。数据库暂时不可用时应用照样能启动，
 * /health/ready 会如实报告 down，负载均衡器据此暂停导流，而不是让进程反复崩溃重启。
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: AppConfig) {
    super({
      adapter: new PrismaPg({
        connectionString: config.database.url,
        max: config.database.poolMax,
        // Neon 闲置一段时间后计算节点会休眠，冷启动需要几秒钟，所以连接超时给宽一些
        connectionTimeoutMillis: 10_000,
        idleTimeoutMillis: 30_000,
      }),
      log: [{ emit: 'event', level: 'warn' }],
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
