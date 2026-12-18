import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../errors/app-error.js';
import { normalizeException } from './all-exceptions.filter.js';

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('db says no: secret SQL here', {
    code,
    clientVersion: 'test',
  });
}

describe('normalizeException', () => {
  it('maps AppError with its code, status and details', () => {
    const n = normalizeException(
      new AppError('INSUFFICIENT_STOCK', 'Only 2 left', [{ path: 'items.0', message: 'x' }]),
    );
    expect(n).toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK', unexpected: false });
    expect(n.details).toHaveLength(1);
  });

  it('maps Nest HttpExceptions by status', () => {
    expect(normalizeException(new ForbiddenException())).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(normalizeException(new BadRequestException('bad'))).toMatchObject({
      status: 400,
      message: 'bad',
    });
  });

  it('does not echo the requested URL on unknown routes', () => {
    const n = normalizeException(new NotFoundException('Cannot GET /api/v1/x?token=abc'));
    expect(n).toMatchObject({ status: 404, message: 'Route not found' });
  });

  it('hides internal messages on 5xx', () => {
    const n = normalizeException(new InternalServerErrorException('db password is hunter2'));
    expect(n.message).toBe('Internal server error');
    expect(n.unexpected).toBe(true);
  });

  it('translates Prisma unique violations to 409 without leaking the DB message', () => {
    const n = normalizeException(prismaError('P2002'));
    expect(n).toMatchObject({ status: 409, code: 'CONFLICT', unexpected: false });
    expect(n.message).not.toContain('secret SQL');
  });

  it('treats unknown Prisma errors and plain errors as 500', () => {
    expect(normalizeException(prismaError('P1001'))).toMatchObject({ status: 500 });
    expect(normalizeException(new Error('boom'))).toMatchObject({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
  });

  it('replaces body-parser details when Nest wraps them in an HttpException', () => {
    const cause = Object.assign(new SyntaxError('Unexpected token } in JSON at position 7'), {
      status: 400,
      type: 'entity.parse.failed',
    });
    const n = normalizeException(new BadRequestException(cause.message, { cause }));
    expect(n).toMatchObject({ status: 400, message: 'Malformed JSON body' });
  });

  it('maps raw body-parser errors', () => {
    expect(normalizeException({ status: 413, type: 'entity.too.large' })).toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
    expect(normalizeException({ status: 400, type: 'entity.parse.failed' })).toMatchObject({
      status: 400,
      message: 'Malformed JSON body',
    });
  });
});
