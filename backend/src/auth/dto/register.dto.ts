import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from '../auth.constants';
import { MaxBytes } from '../validators/max-bytes.validator';
import { toNormalizedEmail, trimString } from './transforms';

/**
 * Only these three fields are accepted. The global ValidationPipe uses
 * forbidNonWhitelisted, so a request containing `role` or `passwordHash`
 * is rejected with 400 instead of being silently ignored.
 */
export class RegisterDto {
  @ApiProperty({ example: 'Asha Verma', minLength: 2, maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty({
    example: 'asha@example.com',
    maxLength: 254,
    description: 'Trimmed and lowercased before saving',
  })
  @Transform(toNormalizedEmail)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    description: `At least ${PASSWORD_MIN_LENGTH} characters and at most ${PASSWORD_MAX_BYTES} bytes in UTF-8 (bcrypt limit)`,
  })
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxBytes(PASSWORD_MAX_BYTES)
  password: string;
}
