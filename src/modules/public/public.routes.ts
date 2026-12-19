import { Router } from 'express';
import {
  getPublicAreas,
  getPublicCategories,
  getPublicRecyclingCenters,
} from './public.controller.js';

export const publicRouter = Router();

publicRouter.get('/categories', getPublicCategories);
publicRouter.get('/areas', getPublicAreas);
publicRouter.get('/recycling-centers', getPublicRecyclingCenters);
