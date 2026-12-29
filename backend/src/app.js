import cors from 'cors'
import express from 'express'
import mongoose from 'mongoose'
import { isCloudinaryConfigured } from './config/cloudinary.js'
import alertRoutes from './routes/alertRoutes.js'
import authRoutes from './routes/authRoutes.js'
import moderationRoutes from './routes/moderationRoutes.js'
import routeRoutes from './routes/routeRoutes.js'
import { LOCAL_UPLOADS_DIR } from './services/storageService.js'

const app = express()

app.use(cors())
app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ extended: true }))
app.use('/uploads', express.static(LOCAL_UPLOADS_DIR))

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'flood-warning-backend',
    dbConnected: mongoose.connection.readyState === 1,
    storageProvider: isCloudinaryConfigured() ? 'cloudinary' : 'local-fallback',
    timestamp: new Date().toISOString(),
  })
})

app.use('/api/auth', authRoutes)
app.use('/api/alerts', alertRoutes)
app.use('/api/moderation', moderationRoutes)
app.use('/api/routes', routeRoutes)

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Không tìm thấy endpoint API yêu cầu.' })
})

app.use((err, _req, res, _next) => {
  if (err?.name === 'ValidationError') {
    const firstMessage = Object.values(err.errors || {})[0]?.message || 'Dữ liệu không hợp lệ.'
    return res.status(400).json({ error: firstMessage })
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({ error: 'Định dạng định danh dữ liệu không hợp lệ.' })
  }

  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Cú pháp JSON gửi lên không hợp lệ.' })
  }

  const statusCode =
    Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500

  if (statusCode >= 500) {
    console.error('[API Error]', err)
  }

  return res.status(statusCode).json({
    error: err?.message || 'Đã xảy ra lỗi hệ thống trên máy chủ.',
  })
})

export default app
