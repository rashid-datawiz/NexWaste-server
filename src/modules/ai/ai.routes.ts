import { Router } from 'express';
import { verifyJWT } from '../../middleware/auth.middleware.js';
import { postAiChat } from './ai.controller.js';

export const aiRouter = Router();

aiRouter.post('/chat', verifyJWT, postAiChat);
