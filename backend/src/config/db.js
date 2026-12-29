import mongoose from 'mongoose'

export function isPlaceholderMongoUri(uri) {
  if (!uri || typeof uri !== 'string') return true
  return uri.includes('<username>') || uri.includes('<password>') || uri.includes('<cluster>')
}

export async function connectDB() {
  const uri = process.env.MONGODB_URI?.trim()

  if (!uri || isPlaceholderMongoUri(uri)) {
    throw new Error(
      'Thiếu hoặc chưa điền MONGODB_URI hợp lệ trong backend/.env (xem mẫu tại backend/.env.example).',
    )
  }

  mongoose.set('strictQuery', true)
  const connection = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
  })

  console.log(`[DB] Đã kết nối MongoDB: ${connection.connection.host}/${connection.connection.name}`)
  return connection
}
