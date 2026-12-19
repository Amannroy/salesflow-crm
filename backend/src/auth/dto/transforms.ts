import type { TransformFnParams } from 'class-transformer';
import { normalizeEmail } from '../../common/email';

// Transforms run before validation (ValidationPipe has transform: true).
// Non-string values are passed through untouched so @IsString/@IsEmail reject them.

export const trimString = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

export const toNormalizedEmail = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? normalizeEmail(value) : value;
