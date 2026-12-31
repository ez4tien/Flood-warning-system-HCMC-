import mongoose from 'mongoose'

export function computeInitials(displayName = '') {
  const initials = String(displayName)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase('vi-VN') ?? '')
    .join('')
  return initials || 'ND'
}

const userSchema = new mongoose.Schema(
  {
    displayName: {
      type: String,
      required: [true, 'Tên hiển thị là bắt buộc.'],
      trim: true,
      minlength: [2, 'Tên hiển thị cần ít nhất 2 ký tự.'],
      maxlength: [80, 'Tên hiển thị tối đa 80 ký tự.'],
    },
    email: {
      type: String,
      required: [true, 'Email là bắt buộc.'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email không hợp lệ.'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'moderator', 'admin'],
      default: 'user',
    },
    contributorStatus: {
      type: String,
      enum: ['unverified', 'under-review', 'verified'],
      default: 'unverified',
    },
    alertDistricts: {
      type: [String],
      default: ['Bình Thạnh', 'Quận 1'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString()
        ret.initials = computeInitials(ret.displayName)
        delete ret.passwordHash
        delete ret.__v
        return ret
      },
    },
  },
)

const User = mongoose.models.User || mongoose.model('User', userSchema)
export default User
