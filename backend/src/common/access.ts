import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { Prisma, UserRole } from '../generated/prisma/client';

export type Tx = Prisma.TransactionClient;

export const isAdmin = (user: AuthenticatedUser): boolean =>
  user.role === UserRole.ADMIN;

const LOCKABLE_TABLES = ['leads', 'deals', 'tasks'] as const;
type LockableTable = (typeof LOCKABLE_TABLES)[number];

/**
 * Locks a row until the surrounding transaction ends, so a permission check
 * and the write that depends on it see the same data. A concurrent
 * reassignment waits instead of slipping in between.
 *
 * - FOR UPDATE: the row itself is about to change.
 * - FOR SHARE:  the row is only referenced (e.g. the lead a task links to).
 *
 * Returns false when the row does not exist.
 */
export async function lockRow(
  tx: Tx,
  table: LockableTable,
  id: string,
  mode: 'UPDATE' | 'SHARE' = 'UPDATE',
): Promise<boolean> {
  if (!LOCKABLE_TABLES.includes(table)) throw new Error('Invalid table');
  const rows = await tx.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id = ${id}::uuid FOR ${Prisma.raw(mode)}`,
  );
  return rows.length > 0;
}

/**
 * Decides who a lead, deal or task is assigned to.
 * - SALES_REP: always themselves; naming anyone else is forbidden.
 * - ADMIN: any SALES_REP or themselves; defaults to `fallback`.
 */
export async function resolveAssignee(
  tx: Tx,
  actor: AuthenticatedUser,
  requestedId: string | undefined,
  fallback: string | null,
  label: string,
): Promise<string | null> {
  if (!isAdmin(actor)) {
    if (requestedId !== undefined && requestedId !== actor.id) {
      throw new ForbiddenException(
        `Sales reps can only assign ${label} to themselves`,
      );
    }
    return actor.id;
  }
  if (requestedId === undefined) return fallback;
  if (requestedId === actor.id) return actor.id;

  const target = await tx.user.findUnique({
    where: { id: requestedId },
    select: { role: true },
  });
  if (!target) throw new BadRequestException('Assigned user does not exist');
  if (target.role !== UserRole.SALES_REP) {
    throw new BadRequestException(
      `${label} can only be assigned to a sales rep or to yourself`,
    );
  }
  return requestedId;
}

export const notFound = (entity: string): NotFoundException =>
  new NotFoundException(`${entity} not found`);
