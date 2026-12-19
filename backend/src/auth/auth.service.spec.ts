import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UserRole } from '../generated/prisma/client';
import type { SafeUser } from '../users/user.select';
import { UsersService } from '../users/users.service';
import { ACCESS_TOKEN_TTL_SECONDS } from './auth.constants';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';

const safeUser: SafeUser = {
  id: '6f1c2a54-0b8e-4a4f-9d2b-1f7d3c1e9a10',
  name: 'Asha Verma',
  email: 'asha@example.com',
  role: UserRole.SALES_REP,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
};

describe('AuthService', () => {
  let service: AuthService;
  const users = {
    create: jest.fn(),
    findForAuthentication: jest.fn(),
  };
  const passwords = {
    hash: jest.fn(),
    verify: jest.fn(),
  };
  const jwt = { signAsync: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();

    // Dependency injection in tests: real AuthService, fake collaborators.
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: PasswordService, useValue: passwords },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('register', () => {
    it('stores the bcrypt hash, never the plaintext password', async () => {
      passwords.hash.mockResolvedValue('$2b$12$hashed');
      users.create.mockResolvedValue(safeUser);

      const result = await service.register({
        name: 'Asha Verma',
        email: 'asha@example.com',
        password: 'plain-password',
      });

      expect(passwords.hash).toHaveBeenCalledWith('plain-password');
      expect(users.create).toHaveBeenCalledWith({
        name: 'Asha Verma',
        email: 'asha@example.com',
        passwordHash: '$2b$12$hashed',
      });
      expect(JSON.stringify(users.create.mock.calls)).not.toContain(
        'plain-password',
      );
      expect(result).toEqual(safeUser);
      expect(result).not.toHaveProperty('passwordHash');
    });

    it('propagates 409 for a duplicate email', async () => {
      passwords.hash.mockResolvedValue('$2b$12$hashed');
      users.create.mockRejectedValue(
        new ConflictException('Email is already registered'),
      );

      await expect(
        service.register({
          name: 'A',
          email: 'asha@example.com',
          password: 'plain-password',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('login', () => {
    const dto = { email: 'asha@example.com', password: 'plain-password' };

    it('returns a Bearer token and a safe profile on success', async () => {
      users.findForAuthentication.mockResolvedValue({
        ...safeUser,
        passwordHash: '$2b$12$hashed',
      });
      passwords.verify.mockResolvedValue(true);
      jwt.signAsync.mockResolvedValue('signed.jwt.token');

      const result = await service.login(dto);

      expect(passwords.verify).toHaveBeenCalledWith(
        'plain-password',
        '$2b$12$hashed',
      );
      expect(jwt.signAsync).toHaveBeenCalledWith({ sub: safeUser.id });
      expect(result).toEqual({
        accessToken: 'signed.jwt.token',
        tokenType: 'Bearer',
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: safeUser,
      });
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('rejects a wrong password with a generic 401 and issues no token', async () => {
      users.findForAuthentication.mockResolvedValue({
        ...safeUser,
        passwordHash: '$2b$12$hashed',
      });
      passwords.verify.mockResolvedValue(false);

      await expect(service.login(dto)).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('gives an unknown email the same 401 and still runs bcrypt', async () => {
      users.findForAuthentication.mockResolvedValue(null);
      passwords.verify.mockResolvedValue(false);

      await expect(service.login(dto)).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
      // A null hash makes PasswordService compare against a dummy hash.
      expect(passwords.verify).toHaveBeenCalledWith('plain-password', null);
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });
  });
});
