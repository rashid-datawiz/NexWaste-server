import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import {
  PAYMENT_STATUSES,
  PROCESSING_STATUSES,
  REQUEST_STATUSES,
  type PaymentStatus,
  type ProcessingStatus,
  type RequestStatus,
} from '../constants/enums.js';

export interface ICollectionRequestItem {
  _id?: Types.ObjectId;
  categoryId: Types.ObjectId;
  categoryNameSnapshot: string;
  unitPriceSnapshot: number;
  estimatedWeightKg: number;
  actualWeightKg: number | null;
  description?: string;
  wasteImage?: string | null;
  recyclableWeightKg: number | null;
  nonRecyclableWeightKg: number | null;
  recyclingCenterId: Types.ObjectId | null;
  processingNotes?: string;
  processingStatus: ProcessingStatus;
}

export interface ICollectionRequest {
  requestNumber: string;
  customerId: Types.ObjectId;
  operatorId: Types.ObjectId | null;
  areaId: Types.ObjectId;
  items: ICollectionRequestItem[];
  pickupAddress: string;
  preferredDate: Date;
  preferredTimeSlot: string;
  instructions?: string;
  scheduledDate: Date | null;
  scheduledTimeSlot: string | null;
  collectedAt: Date | null;
  collectionProofImage?: string | null;
  collectionNotes?: string;
  estimatedFee: number;
  finalFee: number | null;
  status: RequestStatus;
  paymentStatus: PaymentStatus;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type CollectionRequestDocument = HydratedDocument<ICollectionRequest>;

const collectionRequestItemSchema = new Schema<ICollectionRequestItem>(
  {
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: 'WasteCategory',
      required: true,
    },
    categoryNameSnapshot: {
      type: String,
      required: true,
      trim: true,
    },
    unitPriceSnapshot: {
      type: Number,
      required: true,
      min: 0,
    },
    estimatedWeightKg: {
      type: Number,
      required: true,
      min: 0.1,
    },
    actualWeightKg: {
      type: Number,
      default: null,
      validate: {
        validator: (value: number | null) => value === null || value >= 0.1,
        message: 'actualWeightKg must be at least 0.1 kg when set',
      },
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    wasteImage: {
      type: String,
      default: null,
    },
    recyclableWeightKg: {
      type: Number,
      default: null,
      validate: {
        validator: (value: number | null) => value === null || value >= 0,
        message: 'recyclableWeightKg must be non-negative when set',
      },
    },
    nonRecyclableWeightKg: {
      type: Number,
      default: null,
      validate: {
        validator: (value: number | null) => value === null || value >= 0,
        message: 'nonRecyclableWeightKg must be non-negative when set',
      },
    },
    recyclingCenterId: {
      type: Schema.Types.ObjectId,
      ref: 'RecyclingCenter',
      default: null,
    },
    processingNotes: {
      type: String,
      default: '',
      trim: true,
    },
    processingStatus: {
      type: String,
      enum: PROCESSING_STATUSES,
      default: 'PENDING',
    },
  },
  { _id: true }
);

const collectionRequestSchema = new Schema<ICollectionRequest>(
  {
    requestNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    operatorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    areaId: {
      type: Schema.Types.ObjectId,
      ref: 'ServiceArea',
      required: true,
      index: true,
    },
    items: {
      type: [collectionRequestItemSchema],
      required: true,
      validate: {
        validator: (items: ICollectionRequestItem[]) => Array.isArray(items) && items.length >= 1,
        message: 'A collection request must include at least one waste item',
      },
    },
    pickupAddress: {
      type: String,
      required: true,
      trim: true,
    },
    preferredDate: {
      type: Date,
      required: true,
    },
    preferredTimeSlot: {
      type: String,
      required: true,
      trim: true,
    },
    instructions: {
      type: String,
      default: '',
      trim: true,
    },
    scheduledDate: {
      type: Date,
      default: null,
    },
    scheduledTimeSlot: {
      type: String,
      default: null,
    },
    collectedAt: {
      type: Date,
      default: null,
    },
    collectionProofImage: {
      type: String,
      default: null,
    },
    collectionNotes: {
      type: String,
      default: '',
      trim: true,
    },
    estimatedFee: {
      type: Number,
      required: true,
      min: 0,
    },
    finalFee: {
      type: Number,
      default: null,
      validate: {
        validator: (value: number | null) => value === null || value >= 0,
        message: 'finalFee must be non-negative when set',
      },
    },
    status: {
      type: String,
      enum: REQUEST_STATUSES,
      default: 'REQUESTED',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'UNPAID',
      index: true,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

collectionRequestSchema.index({ customerId: 1, createdAt: -1 });
collectionRequestSchema.index({ operatorId: 1, status: 1, createdAt: -1 });

export const CollectionRequestModel: Model<ICollectionRequest> =
  (mongoose.models.CollectionRequest as Model<ICollectionRequest> | undefined) ??
  mongoose.model<ICollectionRequest>('CollectionRequest', collectionRequestSchema);
