import { Router } from 'express';
import { verifyJWT } from '../../middleware/auth.middleware.js';
import {
  getMyNotifications,
  patchAllNotificationsRead,
  patchNotificationRead,
} from './notification.controller.js';

export const notificationRouter = Router();

notificationRouter.use(verifyJWT);

notificationRouter.get('/', getMyNotifications);
notificationRouter.patch('/read-all', patchAllNotificationsRead);
notificationRouter.patch('/:id/read', patchNotificationRead);
