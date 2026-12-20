import mongoose from 'mongoose';
import Stripe from 'stripe';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/http-error.js';
import {
  CollectionRequestModel,
  PaymentModel,
  UserModel,
} from '../../models/index.js';
import {
  createNotifications,
  type CreateNotificationInput,
} from '../notification/notification.service.js';

export const createCheckoutSessionSchema = z
  .object({
    requestId: z
      .string()
      .trim()
      .refine(
        (v) => mongoose.Types.ObjectId.isValid(v),
        'Valid collection request ID is required.'
      ),
  })
  .strict();

let stripeClient: Stripe | null = null;

function getStripeClient(): Stripe {
  if (!env.STRIPE_SECRET_KEY) {
    throw new AppError(
      503,
      'STRIPE_NOT_CONFIGURED',
      'Stripe payment gateway is not configured. Please set STRIPE_SECRET_KEY.'
    );
  }

  if (!stripeClient) {
    stripeClient = new Stripe(env.STRIPE_SECRET_KEY);
  }

  return stripeClient;
}

export async function createStripeCheckoutSession(
  customerId: string,
  customerEmail: string,
  requestId: string
) {
  const stripe = getStripeClient();

  const request = await CollectionRequestModel.findOne({
    _id: requestId,
    customerId: new mongoose.Types.ObjectId(customerId),
  }).lean();

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Collection request not found.');
  }

  // Challenge 4: Never allow creating a session for an already-paid request
  if (request.paymentStatus === 'PAID' || request.status === 'PAID' || request.status === 'COMPLETED') {
    throw new AppError(
      409,
      'ALREADY_PAID',
      'This collection request has already been paid.'
    );
  }

  if (request.status !== 'AWAITING_PAYMENT') {
    throw new AppError(
      409,
      'INVALID_STATUS',
      `Payment can only be initiated when request status is AWAITING_PAYMENT (current status: ${request.status}).`
    );
  }

  if (request.finalFee === null || request.finalFee <= 0) {
    throw new AppError(
      409,
      'INVALID_FINAL_FEE',
      'Final collection fee is not available for payment.'
    );
  }

  // Double-check Payment collection so duplicate successful payments are impossible.
  const existingPaid = await PaymentModel.exists({
    requestId: request._id,
    status: 'PAID',
  });
  if (existingPaid) {
    throw new AppError(
      409,
      'ALREADY_PAID',
      'A verified payment already exists for this collection request.'
    );
  }

  const expectedAmountCents = Math.round(request.finalFee * 100);
  const itemSummary = request.items
    .map(
      (item) =>
        `${item.categoryNameSnapshot}: ${item.actualWeightKg ?? 0} kg × $${item.unitPriceSnapshot.toFixed(2)}/kg`
    )
    .join(' | ');

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: customerEmail,
    client_reference_id: String(request._id),
    line_items: [
      {
        price_data: {
          currency: 'usd',
          unit_amount: expectedAmountCents,
          product_data: {
            name: `NexWaste Collection Fee (${request.requestNumber})`,
            description: itemSummary.slice(0, 450),
          },
        },
        quantity: 1,
      },
    ],
    metadata: {
      requestId: String(request._id),
      customerId,
      requestNumber: request.requestNumber,
    },
    success_url: `${env.CLIENT_URL}/dashboard/requests/${String(request._id)}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.CLIENT_URL}/dashboard/requests/${String(request._id)}?payment=cancelled`,
  });

  if (!session.url) {
    throw new AppError(
      502,
      'STRIPE_SESSION_FAILED',
      'Stripe did not return a checkout session URL.'
    );
  }

  // Record PENDING payment attempt; NEVER mark PAID until webhook verifies it.
  await PaymentModel.create({
    requestId: request._id,
    customerId: new mongoose.Types.ObjectId(customerId),
    stripeSessionId: session.id,
    amount: request.finalFee,
    method: 'STRIPE',
    status: 'PENDING',
    paidAt: null,
  });

  await CollectionRequestModel.updateOne(
    { _id: request._id, paymentStatus: { $in: ['UNPAID', 'FAILED'] } },
    { $set: { paymentStatus: 'PENDING' } }
  );

  return {
    sessionId: session.id,
    url: session.url,
    amount: request.finalFee,
  };
}

function extractPaymentIntentId(
  paymentIntent: string | Stripe.PaymentIntent | null
): string | undefined {
  if (!paymentIntent) return undefined;
  return typeof paymentIntent === 'string' ? paymentIntent : paymentIntent.id;
}

async function handleSuccessfulCheckoutSession(
  session: Stripe.Checkout.Session
): Promise<{ idempotent: boolean }> {
  if (session.payment_status !== 'paid') {
    return { idempotent: true };
  }

  const stripeSessionId = session.id;
  const transactionId = extractPaymentIntentId(session.payment_intent);
  const requestId = session.metadata?.requestId ?? session.client_reference_id;

  if (!requestId || !mongoose.Types.ObjectId.isValid(requestId)) {
    throw new AppError(
      400,
      'INVALID_WEBHOOK_METADATA',
      'Stripe checkout session is missing a valid requestId.'
    );
  }

  // Idempotency guard 1: already processed session or transactionId
  const alreadyPaidPayment = await PaymentModel.findOne({
    status: 'PAID',
    $or: [
      { stripeSessionId },
      ...(transactionId ? [{ transactionId }] : []),
    ],
  }).lean();

  if (alreadyPaidPayment) {
    return { idempotent: true };
  }

  const existingRequest = await CollectionRequestModel.findById(requestId).lean();
  if (!existingRequest) {
    throw new AppError(
      404,
      'NOT_FOUND',
      `Collection request ${requestId} referenced in Stripe webhook was not found.`
    );
  }

  // Idempotency guard 2: request already marked PAID
  if (existingRequest.paymentStatus === 'PAID') {
    return { idempotent: true };
  }

  // Verify gateway amount matches backend finalFee
  const expectedAmountCents = Math.round((existingRequest.finalFee ?? 0) * 100);
  if (
    typeof session.amount_total === 'number' &&
    expectedAmountCents > 0 &&
    session.amount_total !== expectedAmountCents
  ) {
    await PaymentModel.updateOne(
      { stripeSessionId },
      { $set: { status: 'FAILED' } }
    );
    throw new AppError(
      400,
      'PAYMENT_AMOUNT_MISMATCH',
      `Stripe amount (${session.amount_total}) does not match expected fee (${expectedAmountCents}).`
    );
  }

  // Atomic conditional transition: only one concurrent webhook can flip to PAID.
  const updatedRequest = await CollectionRequestModel.findOneAndUpdate(
    {
      _id: existingRequest._id,
      paymentStatus: { $ne: 'PAID' },
    },
    {
      $set: {
        paymentStatus: 'PAID',
        status: 'PAID',
      },
    },
    { new: true }
  ).lean();

  if (!updatedRequest) {
    return { idempotent: true };
  }

  const paidAt = new Date();

  await PaymentModel.findOneAndUpdate(
    { stripeSessionId },
    {
      $set: {
        requestId: updatedRequest._id,
        customerId: updatedRequest.customerId,
        amount:
          updatedRequest.finalFee ??
          (typeof session.amount_total === 'number'
            ? session.amount_total / 100
            : 0),
        method: 'STRIPE',
        status: 'PAID',
        paidAt,
        ...(transactionId ? { transactionId } : {}),
      },
    },
    { upsert: true, new: true }
  );

  // Close any other stale pending attempts for this request so retry records stay clean.
  await PaymentModel.updateMany(
    {
      requestId: updatedRequest._id,
      stripeSessionId: { $ne: stripeSessionId },
      status: 'PENDING',
    },
    { $set: { status: 'FAILED' } }
  );

  const activeAdmins = await UserModel.find({ role: 'ADMIN', isActive: true })
    .select('_id')
    .lean();

  const notifications: CreateNotificationInput[] = [
    {
      userId: updatedRequest.customerId,
      title: 'Payment Verified',
      message: `Your payment of $${(updatedRequest.finalFee ?? 0).toFixed(2)} for ${updatedRequest.requestNumber} has been confirmed.`,
      type: 'PAYMENT',
      link: `/dashboard/requests/${String(updatedRequest._id)}`,
    },
    ...activeAdmins.map((admin) => ({
      userId: admin._id,
      title: 'Payment Received',
      message: `Payment of $${(updatedRequest.finalFee ?? 0).toFixed(2)} verified for request ${updatedRequest.requestNumber}.`,
      type: 'PAYMENT' as const,
      link: '/admin/requests',
    })),
  ];

  if (updatedRequest.operatorId) {
    notifications.push({
      userId: updatedRequest.operatorId,
      title: 'Payment Confirmed — Ready for Recycling',
      message: `Customer paid for ${updatedRequest.requestNumber}. You can now record waste sorting and recycling.`,
      type: 'RECYCLING',
      link: `/operator/requests/${String(updatedRequest._id)}`,
    });
  }

  await createNotifications(notifications);

  return { idempotent: false };
}

async function handleFailedOrExpiredCheckoutSession(
  session: Stripe.Checkout.Session
): Promise<void> {
  const stripeSessionId = session.id;
  const requestId = session.metadata?.requestId ?? session.client_reference_id;

  await PaymentModel.updateOne(
    { stripeSessionId, status: 'PENDING' },
    { $set: { status: 'FAILED' } }
  );

  if (requestId && mongoose.Types.ObjectId.isValid(requestId)) {
    // Only mark FAILED if still PENDING; never overwrite a PAID request.
    await CollectionRequestModel.updateOne(
      { _id: requestId, paymentStatus: 'PENDING' },
      { $set: { paymentStatus: 'FAILED' } }
    );
  }
}

export async function processStripeWebhook(
  rawBody: Buffer,
  signature: string | undefined
) {
  const stripe = getStripeClient();

  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new AppError(
      503,
      'STRIPE_WEBHOOK_NOT_CONFIGURED',
      'STRIPE_WEBHOOK_SECRET is not configured.'
    );
  }

  if (!signature) {
    throw new AppError(
      400,
      'MISSING_STRIPE_SIGNATURE',
      'Missing stripe-signature header.'
    );
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    throw new AppError(
      400,
      'INVALID_STRIPE_SIGNATURE',
      error instanceof Error
        ? `Webhook signature verification failed: ${error.message}`
        : 'Webhook signature verification failed.'
    );
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object as Stripe.Checkout.Session;
      const result = await handleSuccessfulCheckoutSession(session);
      return {
        received: true,
        eventType: event.type,
        idempotent: result.idempotent,
      };
    }

    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed': {
      const session = event.data.object as Stripe.Checkout.Session;
      await handleFailedOrExpiredCheckoutSession(session);
      return {
        received: true,
        eventType: event.type,
        idempotent: false,
      };
    }

    default:
      return {
        received: true,
        eventType: event.type,
        ignored: true,
      };
  }
}
