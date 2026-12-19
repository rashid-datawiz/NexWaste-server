import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';

export interface IWasteCategory {
  name: string;
  slug: string;
  description: string;
  image: string;
  acceptedExamples: string[];
  pricePerKg: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type WasteCategoryDocument = HydratedDocument<IWasteCategory>;

const wasteCategorySchema = new Schema<IWasteCategory>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    acceptedExamples: {
      type: [String],
      default: [],
    },
    pricePerKg: {
      type: Number,
      required: true,
      min: 0,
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

export const WasteCategoryModel: Model<IWasteCategory> =
  (mongoose.models.WasteCategory as Model<IWasteCategory> | undefined) ??
  mongoose.model<IWasteCategory>('WasteCategory', wasteCategorySchema);
