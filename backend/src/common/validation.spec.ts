import { BadRequestException } from '@nestjs/common';
import {
  DATE_ONLY,
  DATE_TIME_WITH_ZONE,
  MONEY,
  parseDateOnly,
  rejectNullFields,
  toMoneyString,
} from './validation';

describe('validation helpers', () => {
  it('MONEY accepts non-negative DECIMAL(14,2) values only', () => {
    for (const ok of ['0', '1', '10.5', '10.55', '999999999999.99'])
      expect(MONEY.test(ok)).toBe(true);
    for (const bad of ['-1', '1.555', '1e5', '1234567890123', '', '1.', '.5'])
      expect(MONEY.test(bad)).toBe(false);
  });

  it('toMoneyString keeps strings and converts finite numbers', () => {
    expect(toMoneyString({ value: 1500.5 } as never)).toBe('1500.5');
    expect(toMoneyString({ value: '12.30' } as never)).toBe('12.30');
    expect(toMoneyString({ value: Infinity } as never)).toBe(Infinity);
  });

  it('dates require an explicit format and time zone', () => {
    expect(DATE_ONLY.test('2027-03-31')).toBe(true);
    expect(DATE_ONLY.test('2027-13-01')).toBe(false);
    expect(DATE_TIME_WITH_ZONE.test('2027-01-15T10:00:00Z')).toBe(true);
    expect(DATE_TIME_WITH_ZONE.test('2027-01-15T10:00:00.123+05:30')).toBe(
      true,
    );
    expect(DATE_TIME_WITH_ZONE.test('2027-01-15T10:00:00')).toBe(false);
  });

  it('parseDateOnly returns midnight UTC and rejects impossible dates', () => {
    expect(parseDateOnly('2028-02-29').toISOString()).toBe(
      '2028-02-29T00:00:00.000Z',
    );
    expect(() => parseDateOnly('2027-02-29')).toThrow(BadRequestException);
  });

  it('rejectNullFields allows only listed nullable fields', () => {
    expect(() =>
      rejectNullFields({ description: null }, ['description']),
    ).not.toThrow();
    expect(() => rejectNullFields({ name: null, title: 'x' })).toThrow(
      'name cannot be null',
    );
  });
});
