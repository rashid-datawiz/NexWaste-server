import mongoose, { type Types } from 'mongoose';
import type { NotificationType } from '../../constants/enums.js';
import { AppError } from '../../lib/http-error.js';
import { NotificationModel } from '../../models/index.js';

export interface CreateNotificationInput {
  userId: string | Types.ObjectId;
  title: string;
  message: string;
  type: NotificationType;
  link?: string | null;
}

export async function createNotification(input: CreateNotificationInput) {
  return NotificationModel.create({
    userId: input.userId,
    title: input.title,
    message: input.message,
    type: input.type,
    link: input.link ?? null,
    isRead: false,
  });
}

export async function createNotifications(inputs: CreateNotificationInput[]) {
  if (inputs.length === 0) {
    return [];
  }
  return NotificationModel.insertMany(
    inputs.map((item) => ({
      userId: item.userId,
      title: item.title,
      message: item.message,
      type: item.type,
      link: item.link ?? null,
      isRead: false,
    }))
  );
}

export async function listUserNotifications(userId: string, limit = 30) {
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  const [notifications, unreadCount] = await Promise.all([
    NotificationModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .lean(),
    NotificationModel.countDocuments({ userId, isRead: false }),
  ]);

  return { notifications, unreadCount };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string
) {
  if (!mongoose.Types.ObjectId.isValid(notificationId)) {
    throw new AppError(400, 'INVALID_ID', 'Invalid notification ID.');
  }

  const updated = await NotificationModel.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { isRead: true } },
    { new: true }
  ).lean();

  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
  }

  return updated;
}

export async function markAllNotificationsRead(userId: string) {
  const result = await NotificationModel.updateMany(
    { userId, isRead: false },
    { $set: { isRead: true } }
  );

  return { modifiedCount: result.modifiedCount };
}
