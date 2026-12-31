import mongoose from 'mongoose'

export const DEFAULT_TTL_BY_ROAD_TYPE = {
  major: 45,
  standard: 75,
  alley: 120,
}

export function computeSeverity(depthCm) {
  const depth = Number(depthCm)
  if (depth >= 40) return 'critical'
  if (depth >= 20) return 'warning'
  return 'watch'
}

export function defaultTitleBySeverity(severity) {
  if (severity === 'critical') return 'Ghi nhận ngập sâu'
  if (severity === 'warning') return 'Ghi nhận ngập từ 20 đến dưới 40 cm'
  return 'Ghi nhận ngập dưới 20 cm'
}

const coordinateSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
  },
  { _id: false },
)

const gpsLocationSchema = new mongoose.Schema(
  {
    lat: { type: Number, min: -90, max: 90 },
    lng: { type: Number, min: -180, max: 180 },
    label: { type: String, trim: true, default: '' },
  },
  { _id: false },
)

const aiCheckSchema = new mongoose.Schema(
  {
    score: { type: Number, min: 0, max: 100, default: 0 },
    flags: { type: [String], default: [] },
    summary: { type: String, default: '' },
    checkedAt: { type: Date, default: null },
  },
  { _id: false },
)

const floodAlertSchema = new mongoose.Schema(
  {
    demoKey: { type: String, unique: true, sparse: true, select: false },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    startLocation: {
      type: String,
      trim: true,
      default: '',
      maxlength: 160,
    },
    endLocation: {
      type: String,
      trim: true,
      default: '',
      maxlength: 160,
    },
    address: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    roadType: {
      type: String,
      enum: ['major', 'standard', 'alley'],
      default: 'standard',
    },
    depthCm: {
      type: Number,
      required: true,
      min: [5, 'Mực nước tối thiểu 5cm.'],
      max: [100, 'Mực nước tối đa 100cm.'],
    },
    severity: {
      type: String,
      enum: ['watch', 'warning', 'critical'],
      required: true,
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
    gpsLocation: {
      type: gpsLocationSchema,
      default: null,
    },
    reportedAtLocal: {
      type: String,
      default: '',
      set: (value) => (value instanceof Date ? value.toISOString() : value ? String(value) : ''),
    },
    lat: {
      type: Number,
      required: true,
      min: -90,
      max: 90,
    },
    lng: {
      type: Number,
      required: true,
      min: -180,
      max: 180,
    },
    path: {
      type: [coordinateSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['pending', 'active', 'resolved', 'expired', 'rejected'],
      default: 'pending',
      index: true,
    },
    aiCheck: {
      type: aiCheckSchema,
      default: () => ({ score: 0, flags: [], summary: '', checkedAt: null }),
    },
    ttlMinutes: {
      type: Number,
      min: 5,
      max: 1440,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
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

floodAlertSchema.index({ status: 1, expiresAt: 1 })
floodAlertSchema.index({ status: 1, createdAt: 1 })

floodAlertSchema.pre('validate', function preValidate(next) {
  if (typeof this.depthCm === 'number' && !Number.isNaN(this.depthCm)) {
    this.severity = computeSeverity(this.depthCm)
  }

  if (!this.ttlMinutes) {
    this.ttlMinutes = DEFAULT_TTL_BY_ROAD_TYPE[this.roadType] ?? DEFAULT_TTL_BY_ROAD_TYPE.standard
  }

  if (!this.title && this.severity) {
    this.title = defaultTitleBySeverity(this.severity)
  }

  if (!this.address && (this.startLocation || this.endLocation)) {
    this.address = [this.startLocation, this.endLocation].filter(Boolean).join(' → ')
  }

  if ((!this.path || this.path.length === 0) && typeof this.lat === 'number' && typeof this.lng === 'number') {
    this.path = [{ lat: this.lat, lng: this.lng }]
  }

  next()
})

const FloodAlert = mongoose.models.FloodAlert || mongoose.model('FloodAlert', floodAlertSchema)
export default FloodAlert
