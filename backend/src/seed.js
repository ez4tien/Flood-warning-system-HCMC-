if (!process.env.MONGODB_URI) await import('dotenv/config')
await import('./scripts/seed.js')
