import { v2 as cloudinary } from 'cloudinary'

function isRealValue(value) {
  if (!value || typeof value !== 'string') return false
  const trimmed = value.trim()
  return Boolean(trimmed) && !trimmed.startsWith('<') && !trimmed.startsWith('your_')
}

export function isCloudinaryConfigured() {
  return (
    isRealValue(process.env.CLOUDINARY_CLOUD_NAME)
    && isRealValue(process.env.CLOUDINARY_API_KEY)
    && isRealValue(process.env.CLOUDINARY_API_SECRET)
  )
}

export function configureCloudinary() {
  if (!isCloudinaryConfigured()) {
    return false
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
    api_key: process.env.CLOUDINARY_API_KEY.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET.trim(),
    secure: true,
  })
  return true
}

export { cloudinary }
