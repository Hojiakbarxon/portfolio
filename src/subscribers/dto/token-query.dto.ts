import { IsString, Matches, MaxLength } from 'class-validator';
import { CONFIRMATION_TOKEN_PATTERN } from '../subscription-tokens.js';

export class ConfirmQueryDto {
  @IsString()
  @Matches(CONFIRMATION_TOKEN_PATTERN, { message: 'token is invalid' })
  token: string;
}

export class UnsubscribeQueryDto {
  @IsString()
  @MaxLength(200)
  @Matches(/^[A-Za-z0-9_.-]+$/, { message: 'token is invalid' })
  token: string;
}
