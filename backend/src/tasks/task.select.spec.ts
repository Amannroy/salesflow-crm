import { TaskStatus } from '../generated/prisma/client';
import { isOverdue } from './task.select';

describe('isOverdue', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const past = new Date('2027-01-10T11:59:59Z');
  const future = new Date('2027-01-10T12:00:01Z');

  it('is true only for past, unfinished tasks', () => {
    expect(isOverdue({ dueDate: past, status: TaskStatus.PENDING }, now)).toBe(
      true,
    );
    expect(
      isOverdue({ dueDate: past, status: TaskStatus.IN_PROGRESS }, now),
    ).toBe(true);
    expect(
      isOverdue({ dueDate: past, status: TaskStatus.COMPLETED }, now),
    ).toBe(false);
    expect(
      isOverdue({ dueDate: future, status: TaskStatus.PENDING }, now),
    ).toBe(false);
  });
});
