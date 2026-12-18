import { Controller, Get, HttpCode, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { readinessResponseSchema, type ReadinessResponse } from '@lvtcg/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { ApiZodResponse } from '../../common/validation/zod.js';
import { HealthService } from './health.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @HttpCode(200)
  @ApiZodResponse(200, z.object({ status: z.literal('ok') }))
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiZodResponse(200, readinessResponseSchema, 'All dependencies are up')
  @ApiZodResponse(503, readinessResponseSchema, 'At least one dependency is down')
  async ready(@Res({ passthrough: true }) res: Response): Promise<ReadinessResponse> {
    const result = await this.health.readiness();
    res.status(result.status === 'ok' ? 200 : 503);
    return result;
  }
}
