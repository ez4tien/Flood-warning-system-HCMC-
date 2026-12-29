import mongoose from 'mongoose'

const clearanceAiCheckSchema = new mongoose.Schema(
  {
    score: { type: Number, min: 0, max: 100, default: 0 },
    suspicious: { type: Boolean, default: false },
    reason: { type: String, default: '' },
  },
  { _id: false },
)

const clearanceReportSchema = new mongoose.Schema(
  {
    alertId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FloodAlert',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    note: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    photoUrl: {
      type: String,
      default: null,
    },
    photoPublicId: {
      type: String,
      default: null,
    },
    reportedAtLocal: {
      type: String,
      default: '',
      set: (value) => (value instanceof Date ? value.toISOString() : value ? String(value) : ''),
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    aiCheck: {
      type: clearanceAiCheckSchema,
      default: () => ({ score: 0, suspicious: false, reason: '' }),
    },
    moderatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    moderationNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: 400,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString()
        delete ret.__v
        return ret
      },
    },
  },
)

clearanceReportSchema.index({ status: 1, createdAt: 1 })
clearanceReportSchema.index({ alertId: 1, userId: 1, status: 1 })

const ClearanceReport =
  mongoose.models.ClearanceReport || mongoose.model('ClearanceReport', clearanceReportSchema)
export default ClearanceReport
