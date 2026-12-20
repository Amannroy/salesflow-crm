import { resolveClientIp } from './client-ip';

const req = (headers: Record<string, string | string[]>, ip = '10.1.1.1') => ({
  headers,
  ip,
});

describe('resolveClientIp', () => {
  it('uses the socket address when no header is configured', () => {
    expect(resolveClientIp('', req({ 'true-client-ip': '203.0.113.7' }))).toBe(
      '10.1.1.1',
    );
  });

  it('reads the configured header, case-insensitively', () => {
    expect(
      resolveClientIp(
        'True-Client-IP',
        req({ 'true-client-ip': ' 203.0.113.7 ' }),
      ),
    ).toBe('203.0.113.7');
  });

  it('never reads X-Forwarded-For', () => {
    expect(
      resolveClientIp(
        'true-client-ip',
        req({ 'x-forwarded-for': '198.51.100.1' }),
      ),
    ).toBe('10.1.1.1');
  });

  it('falls back to the socket address when the header is empty', () => {
    expect(
      resolveClientIp('true-client-ip', req({ 'true-client-ip': '  ' })),
    ).toBe('10.1.1.1');
  });
});
