import mongoose, { Schema, type Types } from 'mongoose';

export interface IIdempotencyRecord {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  scope: string;
  idempotencyKey: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
  expiresAt: Date;
  createdAt: Date;
}

const idempotencyRecordSchema = new Schema<IIdempotencyRecord>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    scope: { type: String, required: true, trim: true, maxlength: 60 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 128 },
    requestHash: { type: String, required: true, maxlength: 64 },
    statusCode: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

idempotencyRecordSchema.index(
  { instituteId: 1, scope: 1, idempotencyKey: 1 },
  { unique: true }
);

export const IdempotencyRecordModel = mongoose.model<IIdempotencyRecord>(
  'IdempotencyRecord',
  idempotencyRecordSchema
);
