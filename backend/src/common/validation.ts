import { BadRequestException } from '@nestjs/common';
import type { TransformFnParams } from 'class-transformer';
import {
  ValidateBy,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';

/** Calendar date, e.g. 2027-03-31. */
export const DATE_ONLY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Date-time with an explicit time zone (Z or ±hh:mm). Without one, JavaScript
 * would silently interpret the value in the server's local time zone.
 */
export const DATE_TIME_WITH_ZONE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * A real point in time: DATE_TIME_WITH_ZONE format, a calendar date that
 * exists (no 30 February) and a valid time and offset.
 */
export function isDateTimeWithZone(value: unknown): boolean {
  if (typeof value !== 'string' || !DATE_TIME_WITH_ZONE.test(value)) {
    return false;
  }
  const day = value.slice(0, 10);
  const calendar = new Date(`${day}T00:00:00.000Z`);
  if (
    Number.isNaN(calendar.getTime()) ||
    calendar.toISOString().slice(0, 10) !== day
  ) {
    return false;
  }
  return !Number.isNaN(new Date(value).getTime());
}

export const IsDateTimeWithZone = (options?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'isDateTimeWithZone',
      validator: {
        validate: isDateTimeWithZone,
        defaultMessage: (args) =>
          `${args?.property ?? 'value'} must be a valid ISO 8601 date-time with a time zone, e.g. 2027-01-15T10:00:00Z`,
      },
    },
    options,
  );

/**
 * Like @IsOptional(), but only a missing field is skipped: an explicit null
 * is still validated, so it is rejected with 400 instead of reaching the
 * database. Use @IsOptional() only for fields that may really be null.
 */
export const IsOptionalNotNull = (options?: ValidationOptions) =>
  ValidateIf((_object, value) => value !== undefined, options);

/** Non-negative amount that fits DECIMAL(14,2): up to 12 integer digits and 2 decimals. */
export const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

/** Accepts JSON numbers or strings for money and keeps the exact decimal text. */
export const toMoneyString = ({ value }: TransformFnParams): unknown =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : value;

/** Query strings arrive as text: only "true" and "false" are accepted. */
export const toBoolean = ({ value }: TransformFnParams): unknown =>
  value === 'true' ? true : value === 'false' ? false : value;

/** Parses a validated DATE_ONLY string as midnight UTC (a `date` column). */
export const parseDateOnly = (value: string): Date => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException(`Invalid calendar date: ${value}`);
  }
  return date;
};

export const formatDateOnly = (date: Date): string =>
  date.toISOString().slice(0, 10);

/**
 * Update DTOs mark every field optional, which also lets `null` through.
 * Only the listed fields may be cleared with null.
 */
export function rejectNullFields(
  dto: object,
  nullable: readonly string[] = [],
): void {
  const invalid = Object.entries(dto)
    .filter(([key, value]) => value === null && !nullable.includes(key))
    .map(([key]) => key);
  if (invalid.length > 0) {
    throw new BadRequestException(`${invalid.join(', ')} cannot be null`);
  }
}
