import { Router } from 'express';
import { notificationRouter } from '../modules/notification/notification.routes.js';
import { publicRouter } from '../modules/public/public.routes.js';
import { uploadRouter } from '../modules/upload/upload.routes.js';
import { userRouter } from '../modules/user/user.routes.js';

const apiRouter = Router();

apiRouter.use('/public', publicRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/upload', uploadRouter);

export default apiRouter;
