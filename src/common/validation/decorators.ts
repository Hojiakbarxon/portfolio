import { Transform } from 'class-transformer';
import { ValidateIf } from 'class-validator';

/** Trims string input; other values are left untouched for validation. */
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/**
 * For PATCH DTOs: the field may be omitted, but if present it is validated
 * (so `null` is rejected for required columns, unlike @IsOptional()).
 */
export const IsOptionalNotNull = () => ValidateIf((_object, value) => value !== undefined);

/** Lower-case kebab-case slugs, e.g. "understanding-jwt-authentication". */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Options for absolute http(s) URLs. */
export const HTTP_URL_OPTIONS = {
  protocols: ['http', 'https'],
  require_protocol: true,
  require_tld: false,
};
