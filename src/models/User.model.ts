import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';
import { USER_ROLES, type UserRole } from '../constants/enums.js';

export interface IUser {
  name: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  image?: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    image: {
      type: String,
      default: null,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'CUSTOMER',
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    // Better Auth's MongoDB adapter uses the singular "user" collection by default.
    collection: 'user',
    timestamps: true,
  }
);

export const UserModel: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) ??
  mongoose.model<IUser>('User', userSchema);
