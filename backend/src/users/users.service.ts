import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '../generated/prisma/client';
import { normalizeEmail } from '../common/email';
import { PrismaService } from '../prisma/prisma.service';
import {
  SafeUser,
  safeUserSelect,
  SalesRep,
  salesRepSelect,
} from './user.select';

export interface CreateUserData {
  name: string;
  email: string;
  passwordHash: string;
}

/** User including the password hash. Internal to authentication only. */
export type UserWithPasswordHash = SafeUser & { passwordHash: string };

/** PostgreSQL unique-constraint violation, as reported by Prisma. */
const UNIQUE_VIOLATION = 'P2002';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates a SALES_REP. The role is set here, never taken from client input.
   *
   * Duplicate emails are detected by the database's unique index rather than a
   * "check, then insert" query, so two concurrent registrations with the same
   * email cannot both succeed: the second insert fails and becomes a 409.
   */
  async create(data: CreateUserData): Promise<SafeUser> {
    try {
      return await this.prisma.user.create({
        data: {
          name: data.name,
          email: normalizeEmail(data.email),
          passwordHash: data.passwordHash,
          role: UserRole.SALES_REP,
        },
        select: safeUserSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  /** For login only: the result includes passwordHash and must not be returned to clients. */
  findForAuthentication(email: string): Promise<UserWithPasswordHash | null> {
    return this.prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
      select: { ...safeUserSelect, passwordHash: true },
    });
  }

  findById(id: string): Promise<SafeUser | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: safeUserSelect,
    });
  }

  findSalesReps(): Promise<SalesRep[]> {
    return this.prisma.user.findMany({
      where: { role: UserRole.SALES_REP },
      select: salesRepSelect,
      orderBy: [{ name: 'asc' }, { email: 'asc' }],
    });
  }
}
