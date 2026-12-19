import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import {
  PAYMENT_RECORD_STATUSES,
  type PaymentRecordStatus,
} from '../constants/enums.js';

export interface IPayment {
  requestId: Types.ObjectId;
  customerId: Types.ObjectId;
  stripeSessionId: string;
  transactionId?: string;
  amount: number;
  method: string;
  status: PaymentRecordStatus;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentDocument = HydratedDocument<IPayment>;

const paymentSchema = new Schema<IPayment>(
  {
    requestId: {
      type: Schema.Types.ObjectId,
      ref: 'CollectionRequest',
      required: true,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    stripeSessionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    transactionId: {
      type: String,
      sparse: true,
      unique: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    method: {
      type: String,
      default: 'STRIPE',
      trim: true,
    },
    status: {
      type: String,
      enum: PAYMENT_RECORD_STATUSES,
      default: 'PENDING',
      index: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index({ customerId: 1, createdAt: -1 });

export const PaymentModel: Model<IPayment> =
  (mongoose.models.Payment as Model<IPayment> | undefined) ??
  mongoose.model<IPayment>('Payment', paymentSchema);
