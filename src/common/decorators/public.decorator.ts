import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opts an /admin route out of JWT authentication (only used for login). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
