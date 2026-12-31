import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline/promises'
import express from 'express'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import { chromium } from 'playwright-core'
import app from './src/app.js'
import { connectDB } from './src/config/db.js'
import { startLifecycleWorker, stopLifecycleWorker } from './src/services/lifecycleService.js'

const checkOnly = process.argv.includes('--check')
let db, server, browser, terminal
function check(ok, message) {
  if (!ok) throw new Error(message)
}

async function start() {
  for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
    delete process.env[key]
  }
  process.env.JWT_SECRET = randomUUID()
  db = await MongoMemoryServer.create()
  process.env.MONGODB_URI = db.getUri('flood_demo')
  execFileSync(process.execPath, ['src/seed.js'], { stdio: 'inherit' })
  await connectDB()
  startLifecycleWorker()
  app.use(express.static('../frontend/dist'))
  // Serve the built UI and API together, without relying on an existing dev server.
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  async function api(path, options) {
    const result = await fetch(base + '/api/' + path, { signal: AbortSignal.timeout(12000), ...options })
    check(result.ok, path + ' HTTP ' + result.status)
    return result.json()
  }
  check((await api('health')).dbConnected, 'MongoDB chưa sẵn sàng')
  check((await api('alerts')).total === 5, 'Thiếu cảnh báo đang hoạt động')
  check((await api('alerts?status=history')).total === 2, 'Thiếu dữ liệu lịch sử')
  for (const [role, name, password] of [
    ['user', 'nguyen.an', 'User@123456'],
    ['moderator', 'moderator', 'Mod@123456'],
    ['admin', 'admin', 'Admin@123456'],
  ]) {
    const auth = await api('auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: name + '@floodwarning.vn', password }),
    })
    check(auth.user.role === role, 'Sai vai trò ' + role)
    if (role !== 'user') {
      const { queue } = await api('moderation/queue', { headers: { Authorization: 'Bearer ' + auth.token } })
      check(queue.length === 2 && queue[0].item.depthCm === 42 && queue[1].item.depthCm === 18,
        'Hàng đợi FIFO chưa đúng')
    }
  }
  console.log('[OK] MongoDB, API, 3 tài khoản, 5 điểm ngập, 2 bài chờ và 2 bài lịch sử.')
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.report-button').waitFor({ timeout: 12000 })
  await page.locator('img.leaflet-tile-loaded').first().waitFor({ timeout: 9000 })
    .catch(() => console.warn('[!] Chưa tải được nền OpenStreetMap. Kiểm tra mạng trước khi demo.'))
  check(!errors.length, errors.join('\n'))
  await browser.close()
  browser = null
  try {
    const plan = await api('routes/plan', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin: { lat: 10.783, lng: 106.707 }, destination: { lat: 10.795, lng: 106.723 } }),
    })
    check(!plan.fallback && plan.routes.length, 'Đang dùng tuyến mô phỏng')
    console.log('[OK] OSRM trả về ' + plan.routes.length + ' tuyến.')
  } catch (error) {
    console.warn('[!] Chưa xác nhận được định tuyến trực tuyến:', error.message)
  }
  console.log('[OK] Giao diện và API đã sẵn sàng.')
  if (checkOnly) return
  console.log(base + '\nGiữ cửa sổ này mở. Nhấn Enter để dừng và xóa dữ liệu MongoDB tạm.')
  try { execFileSync('cmd.exe', ['/d', '/c', 'start', '', base]) }
  catch { console.warn('Hãy mở đường dẫn phía trên bằng trình duyệt.') }
  terminal = createInterface({ input: process.stdin, output: process.stdout })
  terminal.once('SIGINT', () => terminal.close())
  terminal.once('line', () => terminal.close())
  await once(terminal, 'close')
}

try {
  await start()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  terminal?.close()
  await browser?.close()
  stopLifecycleWorker()
  server?.close()
  await mongoose.disconnect()
  await db?.stop()
}
