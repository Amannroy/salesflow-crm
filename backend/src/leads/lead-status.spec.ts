import { LeadStatus } from '../generated/prisma/client';
import { canTransitionLead, EDITABLE_LEAD_STATUSES } from './lead-status';

describe('lead status rules', () => {
  it('never lets clients set CONVERTED directly', () => {
    expect(EDITABLE_LEAD_STATUSES).not.toContain(LeadStatus.CONVERTED);
  });

  it.each([
    ['NEW', 'CONTACTED'],
    ['NEW', 'QUALIFIED'],
    ['CONTACTED', 'QUALIFIED'],
    ['QUALIFIED', 'LOST'],
    ['LOST', 'NEW'],
    ['QUALIFIED', 'QUALIFIED'],
  ] as const)('allows %s -> %s', (from, to) => {
    expect(canTransitionLead(from, to)).toBe(true);
  });

  it.each([
    ['CONVERTED', 'QUALIFIED'],
    ['CONVERTED', 'LOST'],
    ['LOST', 'QUALIFIED'],
    ['CONTACTED', 'NEW'],
  ] as const)('rejects %s -> %s', (from, to) => {
    expect(canTransitionLead(from, to)).toBe(false);
  });
});
