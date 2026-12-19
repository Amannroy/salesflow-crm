import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { SafeUser } from '../users/user.select';
import { UsersService } from '../users/users.service';
import { ACCESS_TOKEN_TTL_SECONDS } from './auth.constants';
import type { LoginDto } from './dto/login.dto';
import type { LoginResponseDto } from './dto/login-response.dto';
import type { RegisterDto } from './dto/register.dto';
import type { JwtPayload } from './interfaces/auth.types';
import { PasswordService } from './password.service';

/** Same message for every failure, so it does not reveal which part was wrong. */
const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
  ) {}

  /** Creates a SALES_REP account. Throws 409 if the email is already taken. */
  async register(dto: RegisterDto): Promise<SafeUser> {
    const passwordHash = await this.passwords.hash(dto.password);
    return this.users.create({
      name: dto.name,
      email: dto.email,
      passwordHash,
    });
  }

  async login(dto: LoginDto): Promise<LoginResponseDto> {
    const user = await this.users.findForAuthentication(dto.email);

    // Always run bcrypt, even when the user does not exist (see PasswordService).
    const passwordMatches = await this.passwords.verify(
      dto.password,
      user?.passwordHash ?? null,
    );
    if (!user || !passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    // Remove the hash before the object goes anywhere near the response.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash, ...safeUser } = user;

    const payload: JwtPayload = { sub: user.id };
    const accessToken = await this.jwt.signAsync(payload);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: safeUser,
    };
  }
}
