import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middleware/auth.middleware.js';
import {
  getCustomerDashboardHandler,
  getCustomerPayments,
  getCustomerRequest,
  getCustomerRequests,
  patchCancelCustomerRequest,
  postCustomerRequest,
} from './customer.controller.js';

export const customerRouter = Router();

customerRouter.use(verifyJWT, requireRole('CUSTOMER'));

customerRouter.get('/dashboard', getCustomerDashboardHandler);
customerRouter.post('/requests', postCustomerRequest);
customerRouter.get('/requests', getCustomerRequests);
customerRouter.get('/requests/:id', getCustomerRequest);
customerRouter.patch('/requests/:id/cancel', patchCancelCustomerRequest);
customerRouter.get('/payments', getCustomerPayments);
