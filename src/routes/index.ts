import { Router } from 'express';
import { adminRouter } from '../modules/admin/admin.routes.js';
import { aiRouter } from '../modules/ai/ai.routes.js';
import { customerRouter } from '../modules/customer/customer.routes.js';
import { notificationRouter } from '../modules/notification/notification.routes.js';
import { operatorRouter } from '../modules/operator/operator.routes.js';
import { paymentRouter } from '../modules/payment/payment.routes.js';
import { publicRouter } from '../modules/public/public.routes.js';
import { uploadRouter } from '../modules/upload/upload.routes.js';
import { userRouter } from '../modules/user/user.routes.js';

const apiRouter = Router();

apiRouter.use('/public', publicRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/upload', uploadRouter);
apiRouter.use('/ai', aiRouter);
apiRouter.use('/customer', customerRouter);
apiRouter.use('/operator', operatorRouter);
apiRouter.use('/payments', paymentRouter);
apiRouter.use('/admin', adminRouter);

export default apiRouter;
