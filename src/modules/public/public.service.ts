import {
  RecyclingCenterModel,
  ServiceAreaModel,
  WasteCategoryModel,
} from '../../models/index.js';

export async function listActiveCategories() {
  return WasteCategoryModel.find({ isActive: true })
    .sort({ name: 1 })
    .lean();
}

export async function listActiveServiceAreas() {
  return ServiceAreaModel.find({ isActive: true })
    .sort({ city: 1, name: 1 })
    .lean();
}

export async function listActiveRecyclingCenters() {
  return RecyclingCenterModel.find({ isActive: true })
    .sort({ name: 1 })
    .lean();
}
