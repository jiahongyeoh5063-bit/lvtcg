import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../errors/app-error.js';
import { ZodValidationPipe, createZodDto } from './zod.js';

class CreateThingDto extends createZodDto(
  z.object({
    name: z.string().min(1),
    quantity: z.coerce.number().int().positive(),
  }),
) {}

class PlainDto {
  name!: string;
}

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe();

  it('parses, coerces and strips unknown keys', () => {
    const out = pipe.transform(
      { name: 'x', quantity: '3', isAdmin: true },
      { type: 'body', metatype: CreateThingDto },
    );
    expect(out).toEqual({ name: 'x', quantity: 3 });
  });

  it('throws VALIDATION_FAILED with field paths', () => {
    try {
      pipe.transform({ name: '', quantity: -1 }, { type: 'body', metatype: CreateThingDto });
      expect.fail('should throw');
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      const err = e as AppError;
      expect(err.code).toBe('VALIDATION_FAILED');
      expect(err.status).toBe(400);
      expect(err.details?.map((d) => d.path).sort()).toEqual(['name', 'quantity']);
    }
  });

  it('passes through parameters without a zod schema', () => {
    const value = { anything: 1 };
    expect(pipe.transform(value, { type: 'body', metatype: PlainDto })).toBe(value);
    expect(pipe.transform('abc', { type: 'param', metatype: String })).toBe('abc');
  });
});
