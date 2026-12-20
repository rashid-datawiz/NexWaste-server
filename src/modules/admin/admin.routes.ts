import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middleware/auth.middleware.js';
import {
  deleteAdminArea,
  deleteAdminCategory,
  deleteAdminRecyclingCenter,
  getAdminArea,
  getAdminAreas,
  getAdminCategories,
  getAdminCategory,
  getAdminRecyclingCenter,
  getAdminRecyclingCenters,
  patchAdminArea,
  patchAdminCategory,
  patchAdminRecyclingCenter,
  postAdminArea,
  postAdminCategory,
  postAdminRecyclingCenter,
} from './admin-catalog.controller.js';

import { getAdminDashboardHandler } from './admin-dashboard.controller.js';
import {
  deleteAdminOperator,
  getAdminOperator,
  getAdminOperators,
  patchAdminOperator,
  postAdminOperator,
} from './admin-operator.controller.js';

import {
  getAdminRequest,
  getAdminRequests,
  patchApproveAdminRequest,
  patchReassignAdminRequest,
  patchRejectAdminRequest,
} from './admin-request.controller.js';

export const adminRouter = Router();

adminRouter.use(verifyJWT, requireRole('ADMIN'));

// Dashboard Summary & Challenge 3 Analytics
adminRouter.get('/dashboard', getAdminDashboardHandler);

// Waste Categories
adminRouter.get('/categories', getAdminCategories);
adminRouter.get('/categories/:id', getAdminCategory);
adminRouter.post('/categories', postAdminCategory);
adminRouter.patch('/categories/:id', patchAdminCategory);
adminRouter.delete('/categories/:id', deleteAdminCategory);

// Service Areas
adminRouter.get('/areas', getAdminAreas);
adminRouter.get('/areas/:id', getAdminArea);
adminRouter.post('/areas', postAdminArea);
adminRouter.patch('/areas/:id', patchAdminArea);
adminRouter.delete('/areas/:id', deleteAdminArea);

// Recycling Centers
adminRouter.get('/recycling-centers', getAdminRecyclingCenters);
adminRouter.get('/recycling-centers/:id', getAdminRecyclingCenter);
adminRouter.post('/recycling-centers', postAdminRecyclingCenter);
adminRouter.patch('/recycling-centers/:id', patchAdminRecyclingCenter);
adminRouter.delete('/recycling-centers/:id', deleteAdminRecyclingCenter);

// Operators
adminRouter.get('/operators', getAdminOperators);
adminRouter.get('/operators/:id', getAdminOperator);
adminRouter.post('/operators', postAdminOperator);
adminRouter.patch('/operators/:id', patchAdminOperator);
adminRouter.delete('/operators/:id', deleteAdminOperator);

// Collection Requests
adminRouter.get('/requests', getAdminRequests);
adminRouter.get('/requests/:id', getAdminRequest);
adminRouter.patch('/requests/:id/approve', patchApproveAdminRequest);
adminRouter.patch('/requests/:id/reassign', patchReassignAdminRequest);
adminRouter.patch('/requests/:id/reject', patchRejectAdminRequest);
