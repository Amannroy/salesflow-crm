import { toPgConnectionOptions } from './pg-connection';

describe('toPgConnectionOptions', () => {
  it('moves ?schema= out of the URL and into the options', () => {
    const result = toPgConnectionOptions(
      'postgresql://u:p@localhost:5432/db?schema=crm',
    );

    expect(result.schema).toBe('crm');
    expect(result.connectionString).toBe('postgresql://u:p@localhost:5432/db');
  });

  it('defaults to the public schema and keeps other parameters', () => {
    const result = toPgConnectionOptions(
      'postgresql://u:p@localhost:5432/db?sslmode=require',
    );

    expect(result.schema).toBe('public');
    expect(result.connectionString).toBe(
      'postgresql://u:p@localhost:5432/db?sslmode=require',
    );
  });
});
