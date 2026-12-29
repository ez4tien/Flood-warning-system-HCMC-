import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cloudinary, configureCloudinary, isCloudinaryConfigured } from '../config/cloudinary.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const LOCAL_UPLOADS_DIR = path.resolve(__dirname, '../../uploads')

let warnedLocalFallback = false

function extensionFromMime(mimeType = '') {
  if (mimeType.includes('png')) return 'png'
  if (mimeType.includes('webp')) return 'webp'
  if (mimeType.includes('gif')) return 'gif'
  if (mimeType.includes('heic')) return 'heic'
  return 'jpg'
}

function uploadBufferToCloudinary(buffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        quality: 'auto:eco',
        fetch_format: 'auto',
        transformation: [{ width: 1280, crop: 'limit' }],
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error('Không nhận được phản hồi từ Cloudinary.'))
          return
        }
        resolve({
          photoUrl: result.secure_url,
          photoPublicId: result.public_id,
        })
      },
    )

    stream.end(buffer)
  })
}

export async function uploadImage(fileBuffer, options = {}) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new Error('Dữ liệu file ảnh không hợp lệ.')
  }

  const folder = options.folder || 'floodwarning-hcmc'
  configureCloudinary()

  if (isCloudinaryConfigured()) {
    return uploadBufferToCloudinary(fileBuffer, folder)
  }

  if (!warnedLocalFallback) {
    console.warn(
      '[Storage] Chưa cấu hình CLOUDINARY_* trong .env — đang dùng chế độ lưu tạm local tại /uploads.',
    )
    warnedLocalFallback = true
  }

  await fs.mkdir(LOCAL_UPLOADS_DIR, { recursive: true })
  const ext = extensionFromMime(options.mimeType)
  const fileName = `${Date.now()}-${crypto.randomUUID()}.${ext}`
  const targetPath = path.join(LOCAL_UPLOADS_DIR, fileName)
  await fs.writeFile(targetPath, fileBuffer)

  return {
    photoUrl: `/uploads/${fileName}`,
    photoPublicId: `local:${fileName}`,
  }
}

export async function deleteImage(publicId) {
  if (!publicId || typeof publicId !== 'string') {
    return { deleted: false }
  }

  try {
    if (publicId.startsWith('local:')) {
      const safeFileName = path.basename(publicId.slice('local:'.length))
      if (!safeFileName) return { deleted: false }
      await fs.unlink(path.join(LOCAL_UPLOADS_DIR, safeFileName)).catch((error) => {
        if (error.code !== 'ENOENT') throw error
      })
      return { deleted: true, provider: 'local' }
    }

    configureCloudinary()
    if (!isCloudinaryConfigured()) {
      return { deleted: false, reason: 'cloudinary_not_configured' }
    }

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    })
    return { deleted: result?.result === 'ok', provider: 'cloudinary' }
  } catch (error) {
    console.error(`[Storage] Không thể xóa ảnh (${publicId}):`, error.message)
    return { deleted: false, error: error.message }
  }
}
