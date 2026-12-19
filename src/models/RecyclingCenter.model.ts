import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';

export interface IRecyclingCenter {
  name: string;
  address: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type RecyclingCenterDocument = HydratedDocument<IRecyclingCenter>;

const recyclingCenterSchema = new Schema<IRecyclingCenter>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

recyclingCenterSchema.index({ name: 1 }, { unique: true });

export const RecyclingCenterModel: Model<IRecyclingCenter> =
  (mongoose.models.RecyclingCenter as Model<IRecyclingCenter> | undefined) ??
  mongoose.model<IRecyclingCenter>('RecyclingCenter', recyclingCenterSchema);
