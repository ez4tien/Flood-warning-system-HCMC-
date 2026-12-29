import multer from 'multer'

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
])

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8MB
  },
  fileFilter(_req, file, cb) {
    if (ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      cb(null, true)
      return
    }
    const err = new Error('Định dạng file không hỗ trợ. Vui lòng tải lên ảnh JPG, PNG, WEBP hoặc HEIC.')
    err.statusCode = 400
    cb(err)
  },
})

export function uploadSinglePhoto(fieldName = 'photo') {
  return (req, res, next) => {
    multerUpload.single(fieldName)(req, res, (error) => {
      if (!error) {
        next()
        return
      }

      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Dung lượng ảnh vượt quá giới hạn 8MB.' })
          return
        }
        res.status(400).json({ error: `Lỗi tải ảnh lên: ${error.message}` })
        return
      }

      res.status(error.statusCode || 400).json({
        error: error.message || 'Không thể xử lý file ảnh tải lên.',
      })
    })
  }
}
