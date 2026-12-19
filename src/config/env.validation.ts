import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  validateSync,
} from 'class-validator';
import { parseDurationToSeconds } from '../common/utils/duration.js';

@ValidatorConstraint({ name: 'duration' })
class IsDurationConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && parseDurationToSeconds(value) !== null;
  }
  defaultMessage(): string {
    return '$property must be a duration like "30m", "24h" or "1d"';
  }
}

const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/** Environment variables required by the application, validated at startup. */
export class EnvironmentVariables {
  @IsIn(['development', 'production', 'test'])
  NODE_ENV: 'development' | 'production' | 'test' = 'development';

  @Transform(({ value }) => (value === undefined ? 3000 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsUrl({ require_tld: false, require_protocol: true })
  FRONTEND_URL: string;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsString()
  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters long' })
  JWT_SECRET: string;

  @Validate(IsDurationConstraint)
  JWT_EXPIRES_IN: string = '1d';

  @IsString()
  @IsNotEmpty()
  R2_ACCOUNT_ID: string;

  @IsString()
  @IsNotEmpty()
  R2_ACCESS_KEY_ID: string;

  @IsString()
  @IsNotEmpty()
  R2_SECRET_ACCESS_KEY: string;

  @IsString()
  @IsNotEmpty()
  R2_BUCKET_NAME: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  R2_PUBLIC_BASE_URL?: string;

  @IsString()
  @IsNotEmpty()
  MAILTRAP_TOKEN: string;

  @IsEmail()
  MAIL_FROM_EMAIL: string;

  @IsString()
  @IsNotEmpty()
  MAIL_FROM_NAME: string;

  @IsString()
  @MinLength(32, { message: 'SUBSCRIPTION_TOKEN_SECRET must be at least 32 characters long' })
  SUBSCRIPTION_TOKEN_SECRET: string;

  @Validate(IsDurationConstraint)
  SUBSCRIPTION_TOKEN_EXPIRES_IN: string = '24h';

  @Transform(({ value }) => (value === undefined ? 5 * 1024 * 1024 : Number(value)))
  @IsInt()
  @Min(1)
  MAX_IMAGE_SIZE_BYTES: number = 5 * 1024 * 1024;

  @Transform(({ value }) => (value === undefined ? 20 * 1024 * 1024 : Number(value)))
  @IsInt()
  @Min(1)
  MAX_AUDIO_SIZE_BYTES: number = 20 * 1024 * 1024;

  @Transform(({ value }) => (value === undefined ? 10 * 1024 * 1024 : Number(value)))
  @IsInt()
  @Min(1)
  MAX_CV_SIZE_BYTES: number = 10 * 1024 * 1024;
}

/**
 * Used by ConfigModule. Throws a readable error listing invalid variable
 * names (never their values, so secrets are not printed).
 */
export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    exposeDefaultValues: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors
      .map((e) => `  - ${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return validated;
}
