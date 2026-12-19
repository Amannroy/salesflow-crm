import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user-response.dto';
import { ACCESS_TOKEN_TTL_SECONDS } from '../auth.constants';

export class LoginResponseDto {
  @ApiProperty({
    description: 'JWT to send as "Authorization: Bearer <token>"',
  })
  accessToken: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType: 'Bearer';

  @ApiProperty({
    example: ACCESS_TOKEN_TTL_SECONDS,
    description: 'Token lifetime in seconds',
  })
  expiresIn: number;

  @ApiProperty({ type: UserResponseDto })
  user: UserResponseDto;
}
