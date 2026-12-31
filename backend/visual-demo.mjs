import { chromium } from "playwright-core"
import { MongoMemoryServer } from "mongodb-memory-server-core"
import { randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { once } from "node:events"
import { mkdirSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import assert from "node:assert/strict"
import mongoose from "mongoose"
import express from "express"
import app from "./src/app.js"
import { deleteImage } from "./src/services/storageService.js"
import Alert from "./src/models/FloodAlert.js"

const dir = "../docs/ui-demo/"
mkdirSync(dir, { recursive: true })
const db = await MongoMemoryServer.create()
process.env.MONGODB_URI = db.getUri("visual_demo")
process.env.JWT_SECRET = randomUUID()
for (const key of [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
])
  delete process.env[key]
let browser, server
const shots = [],
  errors = []
try {
  execFileSync(process.execPath, ["src/seed.js"], { stdio: "inherit" })
  await mongoose.connect(process.env.MONGODB_URI)
  app.use(express.static("../frontend/dist"))
  server = app.listen(0, "127.0.0.1")
  await once(server, "listening")
  const base = "http://127.0.0.1:" + server.address().port
  browser = await chromium.launch({ channel: "msedge" })
  const nav = (p, t) => p.locator(".nav-item").filter({ hasText: t }).click()
  async function snap(p, title) {
    const close = p.getByLabel("Đóng thông báo", { exact: true })
    if (await close.isVisible()) await close.click()
    await p.waitForTimeout(700)
    await p.evaluate(() => document.fonts.ready)
    const id = String(shots.length + 1).padStart(2, "0")
    const viewport = p.viewportSize()
    const overflow = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".app-page,.app-nav,.page-container,.report-sheet,.detail-drawer,.mod-card,.route-grid,.profile-card,.alert-card",
        ),
      ]
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
        .map((e) => e.className),
    )
    console.log(id, title, overflow)
    if (overflow.length) errors.push([id, overflow])
    await p.screenshot({ path: dir + id + ".png", animations: "disabled" })
    shots.push({ id, title, ...viewport })
  }
  async function login(user, pw, width, height) {
    const p = await browser.newPage({
      viewport: { width, height },
      locale: "vi-VN",
      permissions: ["geolocation"],
      geolocation: { latitude: 10.7908, longitude: 106.71825 },
    })
    p.setDefaultTimeout(12000)
    p.on("pageerror", (e) => errors.push(e.message))
    await p.goto(base, { waitUntil: "domcontentloaded" })
    await nav(p, "Cá nhân")
    await p.locator("[type=email]").waitFor()
    if (user === "nguyen.an") await snap(p, "Đăng nhập tài khoản cộng đồng")
    await p.locator("[type=email]").fill(user + "@floodwarning.vn")
    await p.locator("[type=password]").fill(pw)
    await p.locator("[type=password]").press("Enter")
    await p.getByText("Đăng xuất", { exact: true }).waitFor()
    return p
  }
  const [u, m, c] = await Promise.all([
    login("nguyen.an", "User@123456", 390, 844),
    login("moderator", "Mod@123456", 1440, 1160),
    login("admin", "Admin@123456", 1440, 960),
  ])
  await nav(u, "Bản đồ")
  await nav(c, "Bản đồ")
  await c.locator("img.leaflet-tile-loaded").first().waitFor()
  await c.waitForTimeout(2900)
  await snap(c, "Bản đồ và danh sách điểm ngập")
  await snap(u, "Bản đồ trên điện thoại")
  await u.getByLabel("Thu gọn", { exact: true }).click()
  await snap(u, "Bản đồ mở rộng")
  await u.getByLabel("Mở rộng bảng cảnh báo").click()
  await u
    .locator(".bottom-panel")
    .getByText("Nguy hiểm", { exact: true })
    .first()
    .click()
  await snap(u, "Lọc các điểm nguy hiểm")
  await nav(c, "Cảnh báo")
  await snap(c, "Cảnh báo toàn thành phố")
  await nav(u, "Cảnh báo")
  await snap(u, "Tra cứu cảnh báo")
  await u.locator(".search-box input").fill("Quốc Hương")
  await snap(u, "Tìm theo tên đường")
  await u.locator(".alert-card:visible").first().click()
  await snap(u, "Thông tin ngập và thời hạn hiệu lực")
  await u.keyboard.press("Escape")
  await c
    .getByText(/Lịch sử ngập/)
    .first()
    .click()
  await snap(c, "Lịch sử đã gỡ")
  await nav(c, "Lộ trình")
  await c.getByPlaceholder(/Nhập địa chỉ/).fill("10.783, 106.707")
  await c.getByPlaceholder(/Nhập điểm đến/).fill("10.795, 106.723")
  const [res] = await Promise.all([
    c.waitForResponse((r) => r.url().endsWith("/routes/plan"), {
      timeout: 30000,
    }),
    c.getByText("Tính tuyến và tránh điểm ngập").click(),
  ])
  const plan = await res.json()
  console.log(
    plan.recommendedRouteId,
    plan.routes.map((r) => [r.riskLevel, r.distanceKm]),
  )
  await c.locator(".route-option").first().waitFor()
  await snap(c, "Lộ trình đề xuất")
  await c.locator(".route-option").first().click()
  await snap(c, "Đối chiếu với tuyến gốc")
  await c.locator(".route-option").last().click()
  await c.setViewportSize({ width: 412, height: 915 })
  await snap(c, "Lộ trình trên điện thoại")
  await c.setViewportSize({ width: 1440, height: 960 })
  await nav(c, "Cá nhân")
  await snap(c, "Hồ sơ quản trị viên")
  const select = c.locator(".admin-perspective select:visible")
  await select.selectOption("user")
  await snap(c, "Admin xem như người dân")
  await select.selectOption("moderator")
  await c.locator(".mod-card").nth(1).waitFor()
  await snap(c, "Admin xem như kiểm duyệt viên")
  await c.setViewportSize({ width: 390, height: 844 })
  await nav(c, "Cá nhân")
  await select.selectOption("admin")
  await snap(c, "Chuyển góc nhìn trên điện thoại")
  await m.locator(".nav-item-mod").click()
  await m.locator(".mod-card").nth(1).waitFor()
  await snap(m, "FIFO và điểm tin cậy")
  await m.setViewportSize({ width: 360, height: 800 })
  await snap(m, "Kiểm duyệt trên màn hình nhỏ")
  await m.setViewportSize({ width: 1440, height: 1160 })
  await u.reload({ waitUntil: "domcontentloaded" })
  await u.locator(".report-button").click()
  await u.getByPlaceholder(/VD: Cầu/).fill("10.788, 106.718")
  await u.getByPlaceholder(/VD: Hẻm/).fill("10.794, 106.718")
  const img = await browser.newPage({ viewport: { width: 720, height: 360 } })
  await img.goto(base + "/demo/flood-31.svg")
  await u
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "minh-hoa.png",
      mimeType: "image/png",
      buffer: await img.screenshot(),
    })
  await u.locator("[type=range]").press("ArrowRight")
  await u
    .getByPlaceholder(/Ví dụ: Nước/)
    .fill("Ảnh minh họa ngập 31 cm tại Bình Thạnh.")
  await u.locator(".report-sheet").evaluate((e) => (e.scrollTop = 0))
  await snap(u, "Gửi ảnh và vị trí")
  await u.locator(".submit-report").scrollIntoViewIfNeeded()
  await snap(u, "Chọn độ sâu và ghi chú")
  const [post] = await Promise.all([
    u.waitForResponse(
      (r) => r.url().endsWith("/api/alerts") && r.request().method() === "POST",
      { timeout: 30000 },
    ),
    u.locator(".submit-report").click(),
  ])
  const { alert } = await post.json()
  assert.equal(alert.status, "pending")
  await m.getByLabel("Làm mới hàng đợi").click()
  const card = m.locator(".mod-card").filter({ hasText: alert.address })
  await card.waitFor()
  await card.evaluate((e) => e.scrollIntoView({ block: "center" }))
  await snap(m, "Báo mới chờ xác minh")
  const patch = (btn) =>
    Promise.all([
      m.waitForResponse((r) => r.request().method() === "PATCH" && r.ok()),
      btn.click(),
    ])
  await patch(card.locator(".mod-approve-btn"))
  await u.reload({ waitUntil: "domcontentloaded" })
  await nav(u, "Cảnh báo")
  await u.getByText(alert.address, { exact: true }).first().click()
  await u.getByText("Báo đã hết ngập", { exact: true }).click()
  const submit = u.locator(".clearance-form button[type=submit]")
  await submit.scrollIntoViewIfNeeded()
  await snap(u, "Báo nước rút sau khi duyệt")
  await Promise.all([
    u.waitForResponse(
      (r) => r.url().endsWith("/clear-report") && r.status() === 201,
    ),
    submit.click(),
  ])
  await m.getByLabel("Làm mới hàng đợi").click()
  await m.getByText("Báo hết ngập nghi vấn", { exact: true }).first().waitFor()
  await m.getByText(/Xác nhận hết ngập/).click()
  await snap(m, "Xem xét yêu cầu gỡ đáng nghi")
  await patch(m.getByText(/Xác nhận gỡ điểm ngập này/))
  await u.reload({ waitUntil: "domcontentloaded" })
  await nav(u, "Cảnh báo")
  await u
    .getByText(/Lịch sử ngập/)
    .first()
    .click()
  await u.getByText(alert.address, { exact: true }).first().waitFor()
  await snap(u, "Lịch sử sau khi gỡ")
  const html =
    `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FloodWarning · Giao diện</title>
<style>*{box-sizing:border-box}body{background:#eff5f3;color:#103c35;font:16px/1.5 Segoe UI, sans-serif;margin:0}header{padding:32px;background:#103c35;color:white}main{max-width:1300px;margin:auto;padding:20px}section{margin:18px 0;padding:18px;background:white;border-radius:16px}h1,h2{margin:0 0 10px}h2{font-size:18px}img{max-width:100%;max-height:83vh;display:block;margin:auto}small{color:#536961} @page{size:A4 landscape;margin:9mm}@media print{header{display:none}main,section,body{padding:0;margin:0;background:white}section{break-after:page}img{max-height:163mm}h2{font-size:16px}}</style>
<header><h1>FloodWarning TP.HCM</h1>Edge · Desktop và mobile mô phỏng · Dữ liệu, GPS và ảnh minh họa. Nhấn vào ảnh để xem bản gốc.</header><main>` +
    shots
      .map(
        (s) =>
          `<section><h2>${s.id} · ${s.title} <small> / ${s.width} × ${s.height}</small></h2><a href="${s.id}.png"><img src="${s.id}.png"></a></section>`,
      )
      .join("") +
    "</main></html>"
  writeFileSync(dir + "index.html", html)
  const page = await browser.newPage({ viewport: { width: 1150, height: 800 } })
  await page.goto(pathToFileURL(dir + "index.html").href)
  await page.pdf({
    path: "../docs/FloodWarning-UI.pdf",
    preferCSSPageSize: true,
    printBackground: true,
  })
  await page.addStyleTag({
    content:
      "header,small{display:none}main{display:grid;grid-template-columns:repeat(5,1fr);padding:0}section{margin:2px;padding:2px}img{height:155px;object-fit:contain}h2{font-size:10px;margin:0}",
  })
  await page.screenshot({ path: "../docs/ui-overview.png", fullPage: true })
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server?.close()
  if (mongoose.connection.readyState === 1)
    for (const id of await Alert.distinct("photoPublicId"))
      if (id?.startsWith("local:")) await deleteImage(id)
  await mongoose.disconnect()
  await db.stop()
}
