import 'dotenv/config'
import app from './app.js'
import { configureCloudinary, isCloudinaryConfigured } from './config/cloudinary.js'
import { connectDB } from './config/db.js'
import { startLifecycleWorker, stopLifecycleWorker } from './services/lifecycleService.js'

const PORT = Number(process.env.PORT) || 4000

async function bootstrap() {
  if (!process.env.JWT_SECRET?.trim()) {
    throw new Error('Thiếu biến môi trường JWT_SECRET trong backend/.env.')
  }

  if (configureCloudinary() && isCloudinaryConfigured()) {
    console.log('[Cloudinary] Đã kích hoạt lưu trữ ảnh Cloudinary (chế độ nén auto:eco).')
  } else {
    console.warn(
      '[Cloudinary] Chưa điền CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET — dùng fallback lưu local /uploads.',
    )
  }

  await connectDB()
  startLifecycleWorker(60_000)

  const server = app.listen(PORT, () => {
    console.log(`[Server] FloodWarning Backend đang lắng nghe tại http://localhost:${PORT}`)
  })

  const shutdown = () => {
    stopLifecycleWorker()
    server.close(() => process.exit(0))
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

bootstrap().catch((error) => {
  console.error(`[Startup Error] Không thể khởi chạy máy chủ: ${error.message}`)
  process.exit(1)
})
