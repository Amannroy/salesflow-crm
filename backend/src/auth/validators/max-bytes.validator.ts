import { buildMessage, ValidateBy, ValidationOptions } from 'class-validator';

/**
 * Limits a string's size in UTF-8 bytes rather than characters.
 * Needed for bcrypt, whose limit is 72 bytes: "é" is 1 character but
 * 2 bytes, and an emoji can be 4 bytes.
 */
export function MaxBytes(
  max: number,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return ValidateBy(
    {
      name: 'maxBytes',
      constraints: [max],
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= max,
        defaultMessage: buildMessage(
          (eachPrefix) =>
            `${eachPrefix}$property must not exceed $constraint1 bytes (UTF-8)`,
          validationOptions,
        ),
      },
    },
    validationOptions,
  );
}
