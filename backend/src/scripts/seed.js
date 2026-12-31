import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { connectDB } from '../config/db.js'
import { refreshDemoAlerts } from './demoAlerts.js'
import User from '../models/User.js'

async function runSeed() {
  await connectDB()

  const [modHash, userHash] = await Promise.all([
    bcrypt.hash('Mod@123456', 10),
    bcrypt.hash('User@123456', 10),
  ])

  const moderator = await User.findOneAndUpdate(
    { email: 'moderator@floodwarning.vn', role: 'moderator' },
    {
      $setOnInsert: {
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
    { email: 'nguyen.an@floodwarning.vn', role: 'user' },
    {
      $setOnInsert: {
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

  await User.findOneAndUpdate(
    { email: 'admin@floodwarning.vn', role: 'admin' },
    { $setOnInsert: {
      displayName: 'Quản trị viên Hệ thống',
      passwordHash: await bcrypt.hash('Admin@123456', 10),
      contributorStatus: 'verified',
      alertDistricts: ['Bình Thạnh', 'TP. Thủ Đức', 'Quận 7'],
    } },
    { upsert: true, runValidators: true },
  )
  const count = await refreshDemoAlerts(communityUser, moderator)

  console.log('[Seed] Đã làm mới ' + count + ' báo cáo mẫu tại TP.HCM.')

  await mongoose.disconnect()
}

runSeed().catch(async (error) => {
  console.error('[Seed Error]', error.message)
  await mongoose.disconnect().catch(() => {})
  process.exit(1)
})
