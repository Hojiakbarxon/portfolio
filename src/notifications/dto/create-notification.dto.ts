import { IsIn, IsUUID } from 'class-validator';

export const NOTIFICATION_TYPES = ['POST', 'EVENT', 'PROJECT'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export class CreateNotificationDto {
  @IsIn(NOTIFICATION_TYPES)
  type: NotificationType;

  @IsUUID()
  resourceId: string;
}
