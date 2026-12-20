import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middleware/auth.middleware.js';
import { postCreateCheckoutSession } from './payment.controller.js';

export const paymentRouter = Router();

paymentRouter.post(
  '/create-checkout-session',
  verifyJWT,
  requireRole('CUSTOMER'),
  postCreateCheckoutSession
);
