import type { Request, Response } from 'express';
import { AppError } from '../../lib/http-error.js';
import { getAuthenticatedUser } from '../../middleware/auth.middleware.js';
import {
  createCheckoutSessionSchema,
  createStripeCheckoutSession,
  processStripeWebhook,
} from './payment.service.js';

export async function postCreateCheckoutSession(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const { requestId } = createCheckoutSessionSchema.parse(req.body);
  const data = await createStripeCheckoutSession(user.id, user.email, requestId);
  res.status(201).json({ success: true, data });
}

export async function postStripeWebhook(
  req: Request,
  res: Response
): Promise<void> {
  if (!Buffer.isBuffer(req.body)) {
    throw new AppError(
      400,
      'INVALID_RAW_BODY',
      'Stripe webhook requires a raw request body buffer.'
    );
  }

  const signature = req.get('stripe-signature');
  const result = await processStripeWebhook(req.body, signature);
  res.status(200).json(result);
}
