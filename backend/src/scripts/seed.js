import 'dotenv/config'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { connectDB } from '../config/db.js'
import ClearanceReport from '../models/ClearanceReport.js'
import FloodAlert, { DEFAULT_TTL_BY_ROAD_TYPE } from '../models/FloodAlert.js'
import User from '../models/User.js'

const SAMPLE_FLOOD_ALERTS = [
  {
    title: 'Ngập sâu, không thể lưu thông',
    startLocation: 'Cầu vượt Nguyễn Hữu Cảnh',
    endLocation: 'Hẻm Vạn Khoa',
    address: 'Đường Nguyễn Hữu Cảnh, Bình Thạnh',
    roadType: 'major',
    depthCm: 48,
    severity: 'critical',
    note: 'Nước ngập qua nửa bánh xe máy tại đoạn trũng dưới chân cầu vượt.',
    lat: 10.790836,
    lng: 106.718254,
    path: [
      { lat: 10.788788, lng: 106.718103 },
      { lat: 10.78886, lng: 106.718404 },
      { lat: 10.789062, lng: 106.718286 },
      { lat: 10.789237, lng: 106.718184 },
      { lat: 10.789275, lng: 106.718162 },
      { lat: 10.789483, lng: 106.718041 },
      { lat: 10.789614, lng: 106.717963 },
      { lat: 10.789995, lng: 106.717738 },
      { lat: 10.790062, lng: 106.717804 },
      { lat: 10.790167, lng: 106.717896 },
      { lat: 10.790259, lng: 106.71796 },
      { lat: 10.790408, lng: 106.718059 },
      { lat: 10.790636, lng: 106.718179 },
      { lat: 10.790836, lng: 106.718254 },
      { lat: 10.791026, lng: 106.718306 },
      { lat: 10.7912, lng: 106.718325 },
      { lat: 10.791269, lng: 106.718328 },
      { lat: 10.791431, lng: 106.718343 },
      { lat: 10.791564, lng: 106.718346 },
      { lat: 10.791973, lng: 106.718356 },
      { lat: 10.792784, lng: 106.718379 },
    ],
  },
  {
    title: 'Nước đang dâng nhanh',
    startLocation: 'Giao lộ Ung Văn Khiêm – D2',
    endLocation: 'Tân Cảng',
    address: 'Ung Văn Khiêm, Bình Thạnh',
    roadType: 'standard',
    depthCm: 31,
    severity: 'warning',
    note: 'Mưa lớn kết hợp triều cường làm nước thoát chậm, xe tay ga dễ chết máy.',
    lat: 10.806293,
    lng: 106.716054,
    path: [
      { lat: 10.803295, lng: 106.71583 },
      { lat: 10.804326, lng: 106.715886 },
      { lat: 10.80539, lng: 106.715938 },
      { lat: 10.805849, lng: 106.715969 },
      { lat: 10.806293, lng: 106.716054 },
      { lat: 10.806807, lng: 106.716159 },
      { lat: 10.807628, lng: 106.716367 },
      { lat: 10.808246, lng: 106.71655 },
    ],
  },
  {
    title: 'Ngập nhẹ, di chuyển chậm',
    startLocation: 'Ngã tư Hàng Xanh',
    endLocation: 'Cầu Sơn',
    address: 'Xô Viết Nghệ Tĩnh, Bình Thạnh',
    roadType: 'major',
    depthCm: 16,
    severity: 'watch',
    note: 'Đọng nước sát lề hai bên, các phương tiện vẫn di chuyển chậm được ở làn giữa.',
    lat: 10.798618,
    lng: 106.711091,
    path: [
      { lat: 10.796003, lng: 106.71024 },
      { lat: 10.796315, lng: 106.710368 },
      { lat: 10.796643, lng: 106.710495 },
      { lat: 10.796981, lng: 106.710628 },
      { lat: 10.797381, lng: 106.710784 },
      { lat: 10.79779, lng: 106.710899 },
      { lat: 10.798323, lng: 106.71104 },
      { lat: 10.798618, lng: 106.711091 },
      { lat: 10.798807, lng: 106.711109 },
      { lat: 10.799392, lng: 106.711163 },
      { lat: 10.799871, lng: 106.71122 },
      { lat: 10.800109, lng: 106.711241 },
      { lat: 10.800442, lng: 106.711285 },
      { lat: 10.80076, lng: 106.711316 },
      { lat: 10.80081, lng: 106.71132 },
    ],
  },
]

async function runSeed() {
  await connectDB()

  const [modHash, userHash] = await Promise.all([
    bcrypt.hash('Mod@123456', 10),
    bcrypt.hash('User@123456', 10),
  ])

  const moderator = await User.findOneAndUpdate(
    { email: 'moderator@floodwarning.vn' },
    {
      $set: {
        displayName: 'Điều phối viên TP.HCM',
        email: 'moderator@floodwarning.vn',
        passwordHash: modHash,
        role: 'moderator',
        contributorStatus: 'verified',
        alertDistricts: ['Bình Thạnh', 'Quận 1', 'TP. Thủ Đức'],
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )

  const communityUser = await User.findOneAndUpdate(
    { email: 'nguyen.an@floodwarning.vn' },
    {
      $set: {
        displayName: 'Nguyễn An',
        email: 'nguyen.an@floodwarning.vn',
        passwordHash: userHash,
        role: 'user',
        contributorStatus: 'verified',
        alertDistricts: ['Bình Thạnh', 'Quận 1'],
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )

  await ClearanceReport.deleteMany({})
  await FloodAlert.deleteMany({})

  const now = new Date()
  const alertDocs = SAMPLE_FLOOD_ALERTS.map((sample, index) => {
    const ttlMinutes = DEFAULT_TTL_BY_ROAD_TYPE[sample.roadType]
    const createdAt = new Date(now.getTime() - (index + 2) * 3 * 60_000)
    const approvedAt = new Date(createdAt.getTime() + 60_000)
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000)

    return {
      ...sample,
      userId: communityUser._id,
      gpsLocation: {
        lat: sample.lat,
        lng: sample.lng,
        label: sample.address,
      },
      reportedAtLocal: createdAt.toISOString(),
      status: 'active',
      aiCheck: {
        score: 92,
        flags: [],
        summary: 'Độ tin cậy cao (92/100): Dữ liệu tọa độ thực tế TP.HCM đã qua đối chiếu.',
        checkedAt: createdAt,
      },
      ttlMinutes,
      approvedAt,
      expiresAt,
      moderatedBy: moderator._id,
      moderationNote: 'Đã xác minh dữ liệu khởi tạo hệ thống.',
      createdAt,
    }
  })

  const insertedAlerts = await FloodAlert.insertMany(alertDocs)

  console.log('[Seed] Khởi tạo dữ liệu mẫu thành công:')
  console.log('  - Moderator : moderator@floodwarning.vn / Mod@123456')
  console.log('  - User      : nguyen.an@floodwarning.vn / User@123456')
  console.log(`  - Điểm ngập : ${insertedAlerts.length} tuyến đường đang active tại TP.HCM`)

  await mongoose.disconnect()
}

runSeed().catch(async (error) => {
  console.error('[Seed Error]', error.message)
  await mongoose.disconnect().catch(() => {})
  process.exit(1)
})
