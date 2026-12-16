import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, ROLES, type AccountStatus, type Role } from './enums.js';

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email?: string;
  loginId?: string;
  phone?: string;
  passwordHash: string;
  encryptedPassword?: string;
  role: Role;
  instituteId: Types.ObjectId | null;
  status: AccountStatus;
  mustChangePassword: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    loginId: { type: String, trim: true, uppercase: true, maxlength: 60 },
    phone: { type: String, trim: true, maxlength: 20 },
    passwordHash: { type: String, required: true, select: false },
    encryptedPassword: { type: String, select: false },
    role: { type: String, enum: ROLES, required: true },
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', default: null, index: true },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true },
    mustChangePassword: { type: Boolean, default: false, required: true },
    lastLoginAt: { type: Date }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        delete ret.encryptedPassword;
        delete ret.__v;
        return ret;
      }
    }
  }
);

userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ loginId: 1 }, { unique: true, sparse: true });
userSchema.index({ instituteId: 1, role: 1, status: 1 });

export const UserModel = mongoose.model<IUser>('User', userSchema);
