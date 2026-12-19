import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';

export interface IServiceArea {
  name: string;
  city: string;
  description: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type ServiceAreaDocument = HydratedDocument<IServiceArea>;

const serviceAreaSchema = new Schema<IServiceArea>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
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

serviceAreaSchema.index({ name: 1, city: 1 }, { unique: true });

export const ServiceAreaModel: Model<IServiceArea> =
  (mongoose.models.ServiceArea as Model<IServiceArea> | undefined) ??
  mongoose.model<IServiceArea>('ServiceArea', serviceAreaSchema);
