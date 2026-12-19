import {
  ArgumentMetadata,
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';
import { LoginDto } from './login.dto';
import { RegisterDto } from './register.dto';

// Same options as the global pipe in app.setup.ts.
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const asBody = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
  type: 'body',
  metatype,
});

async function validationErrors(
  metatype: ArgumentMetadata['metatype'],
  body: unknown,
): Promise<string[]> {
  try {
    await pipe.transform(body, asBody(metatype));
    return [];
  } catch (error) {
    if (!(error instanceof BadRequestException)) throw error;
    const response = error.getResponse() as { message: string[] };
    return response.message;
  }
}

const valid = {
  name: 'Asha Verma',
  email: 'asha@example.com',
  password: 'long-enough',
};

describe('RegisterDto', () => {
  it('trims the name and normalizes the email', async () => {
    const dto = (await pipe.transform(
      { ...valid, name: '  Asha Verma  ', email: '  Asha@Example.COM ' },
      asBody(RegisterDto),
    )) as RegisterDto;

    expect(dto).toBeInstanceOf(RegisterDto);
    expect(dto.name).toBe('Asha Verma');
    expect(dto.email).toBe('asha@example.com');
  });

  it('does not alter the password (no trimming)', async () => {
    const dto = (await pipe.transform(
      { ...valid, password: '  spaced pass  ' },
      asBody(RegisterDto),
    )) as RegisterDto;
    expect(dto.password).toBe('  spaced pass  ');
  });

  it.each([
    ['role', { role: 'ADMIN' }],
    ['passwordHash', { passwordHash: '$2b$12$x' }],
    ['id', { id: '6f1c2a54-0b8e-4a4f-9d2b-1f7d3c1e9a10' }],
  ])('rejects the unexpected field "%s"', async (field, extra) => {
    const errors = await validationErrors(RegisterDto, { ...valid, ...extra });
    expect(errors).toContain(`property ${field} should not exist`);
  });

  it('rejects an invalid email', async () => {
    const errors = await validationErrors(RegisterDto, {
      ...valid,
      email: 'not-an-email',
    });
    expect(errors).toContain('email must be an email');
  });

  it('rejects a password shorter than 8 characters', async () => {
    const errors = await validationErrors(RegisterDto, {
      ...valid,
      password: 'short',
    });
    expect(errors.join()).toMatch(/password must be longer than or equal to 8/);
  });

  it('enforces the 72-byte bcrypt limit in bytes, not characters', async () => {
    // 36 x "é" = 72 bytes (allowed); 37 x "é" = 74 bytes (rejected).
    await expect(
      validationErrors(RegisterDto, { ...valid, password: 'é'.repeat(36) }),
    ).resolves.toEqual([]);

    const errors = await validationErrors(RegisterDto, {
      ...valid,
      password: 'é'.repeat(37),
    });
    expect(errors).toContain('password must not exceed 72 bytes (UTF-8)');
  });

  it('rejects a blank name and missing fields', async () => {
    const errors = await validationErrors(RegisterDto, { name: '   ' });
    expect(errors.join()).toMatch(/name must be longer than or equal to 2/);
    expect(errors.join()).toMatch(/email must be an email/);
    expect(errors.join()).toMatch(/password must be a string/);
  });
});

describe('LoginDto', () => {
  it('normalizes the email', async () => {
    const dto = (await pipe.transform(
      { email: ' ASHA@example.com', password: 'x' },
      asBody(LoginDto),
    )) as LoginDto;
    expect(dto.email).toBe('asha@example.com');
  });

  it('rejects unexpected fields and empty passwords', async () => {
    const errors = await validationErrors(LoginDto, {
      email: 'asha@example.com',
      password: '',
      role: 'ADMIN',
    });
    expect(errors).toContain('property role should not exist');
    expect(errors).toContain('password should not be empty');
  });
});
