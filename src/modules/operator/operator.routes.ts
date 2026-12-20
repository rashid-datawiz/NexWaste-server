import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middleware/auth.middleware.js';
import {
  getOperatorDashboardHandler,
  getOperatorRequest,
  getOperatorRequests,
  patchOperatorCollect,
  patchOperatorComplete,
  patchOperatorRecycling,
  patchOperatorSchedule,
} from './operator.controller.js';

export const operatorRouter = Router();

operatorRouter.use(verifyJWT, requireRole('OPERATOR'));

operatorRouter.get('/dashboard', getOperatorDashboardHandler);
operatorRouter.get('/requests', getOperatorRequests);
operatorRouter.get('/requests/:id', getOperatorRequest);
operatorRouter.patch('/requests/:id/schedule', patchOperatorSchedule);
operatorRouter.patch('/requests/:id/collect', patchOperatorCollect);
operatorRouter.patch('/requests/:id/recycling', patchOperatorRecycling);
operatorRouter.patch('/requests/:id/complete', patchOperatorComplete);
