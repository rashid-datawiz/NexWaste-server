import type { Request, Response } from 'express';
import { getAuthenticatedUser } from '../../middleware/auth.middleware.js';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification.service.js';

export async function getMyNotifications(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 30;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 30;

  const { notifications, unreadCount } = await listUserNotifications(user.id, limit);

  res.json({
    success: true,
    data: notifications,
    meta: { unreadCount },
  });
}

export async function patchNotificationRead(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const notificationId = String(req.params.id ?? '');
  const updated = await markNotificationRead(user.id, notificationId);
  res.json({ success: true, data: updated });
}

export async function patchAllNotificationsRead(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const result = await markAllNotificationsRead(user.id);
  res.json({ success: true, data: result });
}
