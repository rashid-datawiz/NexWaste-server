import { Router } from 'express';
import { publicRouter } from '../modules/public/public.routes.js';
import { uploadRouter } from '../modules/upload/upload.routes.js';

const apiRouter = Router();

apiRouter.use('/public', publicRouter);
apiRouter.use('/upload', uploadRouter);

export default apiRouter;
