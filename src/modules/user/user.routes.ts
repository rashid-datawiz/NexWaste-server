import { Router } from 'express';
import { verifyJWT } from '../../middleware/auth.middleware.js';
import { getMyProfile, patchMyProfile } from './user.controller.js';

export const userRouter = Router();

userRouter.use(verifyJWT);

userRouter.get('/me', getMyProfile);
userRouter.patch('/me', patchMyProfile);
