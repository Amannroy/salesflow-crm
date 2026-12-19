import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { PASSWORD_MAX_BYTES } from '../auth.constants';
import { MaxBytes } from '../validators/max-bytes.validator';
import { toNormalizedEmail } from './transforms';

export class LoginDto {
  @ApiProperty({ example: 'asha@example.com' })
  @Transform(toNormalizedEmail)
  @IsEmail()
  @MaxLength(254)
  email: string;

  // No minimum length here: a short password is just "wrong", which gets the
  // same generic 401 as any other mistake. The byte cap avoids bcrypt
  // silently comparing only the first 72 bytes.
  @ApiProperty({ format: 'password' })
  @IsString()
  @IsNotEmpty()
  @MaxBytes(PASSWORD_MAX_BYTES)
  password: string;
}
