import { MongoMemoryServer } from "mongodb-memory-server-core"
import mongoose from "mongoose"
import express from "express"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import app from "./src/app.js"
import { configureCloudinary } from "./src/config/cloudinary.js"
import { deleteImage } from "./src/services/storageService.js"
import Alert from "./src/models/FloodAlert.js"
import { expireDueAlertsLazy } from "./src/services/lifecycleService.js"
import { chromium } from "playwright-core"
const dbName = "qa_" + randomUUID().replaceAll("-", "")
const temp = await MongoMemoryServer.create()
process.env.MONGODB_URI = temp.getUri(dbName)
for (const key of [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
])
  delete process.env[key]
process.env.JWT_SECRET = randomUUID()
let server, browser
const images = new Set()
try {
  await mongoose.connect(process.env.MONGODB_URI)
  assert.equal(mongoose.connection.name, dbName)
  const seedArgs = process.env.npm_execpath
    ? [process.env.npm_execpath, "run", "seed"]
    : ["src/seed.js"]
  for (let i = 0; i < 2; i++)
    execFileSync(process.execPath, seedArgs, { stdio: "inherit" })
  assert.equal(await Alert.countDocuments(), 9)
  assert.equal(await Alert.countDocuments({ status: "active" }), 5)
  assert.equal(await Alert.countDocuments({ status: "expired" }), 2)
  console.log("MongoDB seed x2 OK")
  configureCloudinary()
  app.use(express.static("../frontend/dist"))
  server = app.listen(0, "127.0.0.1")
  await new Promise((resolve) => server.once("listening", resolve))
  const base = "http://127.0.0.1:" + server.address().port
  async function api(
    path,
    token,
    body,
    expected = 200,
    method = body ? "POST" : "GET",
  ) {
    const form = body instanceof FormData
    const res = await fetch(base + "/api/" + path, {
      method,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(!form ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : JSON.stringify(body),
    })
    const data = await res.json()
    assert.equal(res.status, expected, path + " " + res.status)
    return data
  }
  assert.equal((await api("health")).storageProvider, "local-fallback")
  const user = { email: "nguyen.an@floodwarning.vn", password: "User@123456" }
  const mod = { email: "moderator@floodwarning.vn", password: "Mod@123456" }
  const u = (await api("auth/login", null, user)).token
  const m = (await api("auth/login", null, mod)).token
  const reg = await api(
    "auth/register",
    null,
    { displayName: "QA User", email: "qa@example.com", password: randomUUID() },
    201,
  )
  await api(
    "auth/settings",
    reg.token,
    { displayName: "QA Test" },
    200,
    "PATCH",
  )
  await api("auth/me", reg.token)
  await api("alerts/mine", u)
  await api("moderation/queue", u, undefined, 403)
  await api("alerts/mine", null, undefined, 401)
  const admin = { email: "admin@floodwarning.vn", password: "Admin@123456" }
  const ad = (await api("auth/login", null, admin)).token
  const queue = (await api("moderation/queue", ad)).queue
  assert.deepEqual(
    queue.map((x) => x.item.aiCheck.score),
    [91, 58],
  )
  for (const { item } of queue)
    await api(
      "moderation/alerts/" + item.id,
      ad,
      { action: "reject" },
      200,
      "PATCH",
    )
  console.log("Auth + admin FIFO OK")
  const data = {
    address: "QA Bình Thạnh",
    lat: 10.796,
    lng: 106.711,
    depthCm: 48,
  }
  await api("alerts", u, { ...data, depthCm: 110 }, 400)
  const form = new FormData()
  for (const [k, v] of Object.entries(data)) form.set(k, v)
  form.set(
    "photo",
    new Blob(
      [
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        ),
      ],
      { type: "image/png" },
    ),
    "qa.png",
  )
  const { alert } = await api("alerts", u, form, 201)
  assert.ok(alert.photoPublicId)
  images.add(alert.photoPublicId)
  assert.equal((await fetch(base + alert.photoUrl)).ok, true)
  assert.equal((await api("alerts")).alerts.length, 5)
  assert.equal((await api("moderation/queue", m)).queue.length, 1)
  const patch = (kind, id, action) =>
    api("moderation/" + kind + "/" + id, m, { action }, 200, "PATCH")
  await patch("alerts", alert.id, "approve")
  assert.equal((await api("alerts")).alerts.length, 6)
  const { clearanceReport } = await api(
    "alerts/" + alert.id + "/clear-report",
    u,
    {},
    201,
  )
  assert.ok(clearanceReport.aiCheck.suspicious)
  await patch("clearances", clearanceReport.id, "approve")
  assert.equal((await api("alerts?status=history")).alerts.length, 3)
  const reject = (await api("alerts", u, data, 201)).alert
  await patch("alerts", reject.id, "reject")
  console.log("Local upload + moderation + history OK")
  const geo = await api(
    "routes/geocode?q=" + encodeURIComponent("Chợ Bà Chiểu"),
  )
  const plan = await api("routes/plan", null, {
    origin: { coordinate: { lat: 10.788, lng: 106.718 } },
    destination: { coordinate: { lat: 10.794, lng: 106.718 } },
  })
  assert.ok(geo.coordinate && plan.routes.length && !plan.fallback)
  console.log(
    "Geocode",
    geo.coordinate,
    "route count",
    plan.routes.length,
    "fallback",
    plan.fallback,
  )
  browser = await chromium.launch({ channel: "msedge", headless: true })
  const errors = []
  async function login(account, width) {
    const p = await browser.newPage({ viewport: { width, height: 850 } })
    p.setDefaultTimeout(10000)
    p.on("pageerror", (e) => errors.push(e.stack || e.message))
    await p.goto(base, { waitUntil: "domcontentloaded" })
    await p.getByText("Cá nhân", { exact: true }).click()
    await p.locator("input[type=email]").fill(account.email)
    await p.locator("input[type=password]").fill(account.password)
    await p.locator("input[type=password]").press("Enter")
    await p.waitForFunction(
      () => !!localStorage.getItem("floodwarning_jwt_token"),
    )
    return p
  }
  const probe = await login(user, 1280)
  const fail = route => route.fulfill({status: 503, json: {error: "HTTP 503"}})
  const active = /\/api\/alerts\?.*status=active/
  await probe.route(active, fail)
  await probe.reload({waitUntil:"domcontentloaded"})
  await probe.getByText("Thử kết nối lại").first().waitFor()
  const tab = name => probe.locator(".nav-item").filter({hasText:name}).click()
  await tab("Cảnh báo")
  await probe.getByText(/Không tải được cảnh báo/).waitFor()
  await tab("Lộ trình")
  const calculate = probe.locator(".route-page form button[type=submit]")
  assert.ok(await calculate.isDisabled())
  assert.equal(await probe.locator(".route-option").count(),0)
  await probe.unroute(active)
  await probe.route(active, route => route.fulfill({json:{alerts:[],total:0}}))
  await probe.locator(".route-page").getByText("Thử lại").click()
  await tab("Cảnh báo")
  await probe.locator(".alerts-page").getByText("Chưa có báo cáo ngập được xác minh").waitFor()
  await probe.unroute(active)
  await probe.reload({waitUntil:"domcontentloaded"})
  await probe.locator(".alert-list .alert-card").first().waitFor()
  assert.doesNotMatch(await probe.locator(".alert-list").innerText(), /đang dâng nhanh/)
  await probe.setViewportSize({width:390,height:844})
  const refresh = () => probe.evaluate(() => window.dispatchEvent(new Event('focus')))
  await probe.route(active,fail)
  await refresh()
  await probe.locator('.map-offline').waitFor()
  await probe.locator('.map-stage .flood-depth-tooltip').first().waitFor({state:'detached'})
  await probe.unroute(active)
  await probe.locator('.map-offline').click()
  await probe.locator('.alert-list .alert-card').first().click()
  await probe.route(active, route => route.fulfill({json:{alerts:[],total:0}}))
  await refresh()
  await probe.getByText(/Điểm này không còn trong danh sách/).waitFor()
  assert.equal(await probe.getByText('Báo đã hết ngập',{exact:true}).count(),0)
  await probe.getByRole('button',{name:'Quay lại bản đồ',exact:true}).click()
  await probe.unroute(active)
  await probe.setViewportSize({width:1280,height:850})
  await probe.reload({waitUntil:'domcontentloaded'})
  await probe.locator('.alert-list .alert-card').first().waitFor()
  console.log('Stale map, retry and removed alert in open drawer OK')
  await tab("Lộ trình")
  const planUrl = "**/api/routes/plan"
  await probe.route(planUrl, route => route.fulfill({json:plan}))
  await calculate.click()
  await probe.locator(".route-option").first().waitFor()
  await probe.getByPlaceholder(/Nhập điểm đến/).fill("Chợ Bến Thành")
  assert.equal(await probe.locator(".route-option").count(),0)
  await probe.unroute(planUrl)
  await probe.route(planUrl, fail)
  await calculate.click()
  await probe.locator(".route-routing-error").first().waitFor()
  assert.equal(await probe.locator(".route-option").count(),0)
  await probe.unroute(planUrl)
  await probe.route(planUrl, route => route.fulfill({json:{...plan,fallback:true}}))
  await probe.locator(".report-label").click()
  await probe.getByPlaceholder(/VD: Cầu/).fill("10.788, 106.718")
  const end = probe.getByPlaceholder(/VD: Hẻm/)
  await end.fill("10.794, 106.718")
  let sent = false
  probe.on("request", r => { if(r.method()==="POST" && r.url().endsWith("/api/alerts")) sent=true })
  await probe.locator(".submit-report").click()
  await probe.getByText(/Chưa xác minh được đoạn đường/).first().waitFor()
  assert.equal(await end.inputValue(),"10.794, 106.718")
  assert.equal(sent,false)
  await probe.close()
  console.log("503, empty data, neutral titles, stale route and fallback report OK")
  const [a, b] = await Promise.all([login(user, 390), login(mod, 1366)])
  for (const p of [a, b])
    assert.equal(await p.locator(".admin-perspective").count(), 0)
  const c = await login(admin, 1366)
  const select = c.locator(".admin-perspective select:visible")
  const token = () =>
    c.evaluate(() => localStorage.getItem("floodwarning_jwt_token"))
  const original = await token()
  await select.selectOption("user")
  assert.equal(await c.locator(".nav-item-mod").count(), 0)
  await select.selectOption("moderator")
  await c.getByLabel("Làm mới hàng đợi").waitFor()
  await c.setViewportSize({ width: 390, height: 850 })
  await c.locator(".nav-item").filter({ hasText: "Cá nhân" }).click()
  await select.selectOption("admin")
  await c.getByText("Mở Kiểm duyệt").click()
  await c.getByLabel("Làm mới hàng đợi").waitFor()
  assert.equal(await token(), original)
  for (const photo of await Alert.distinct("photoUrl")) {
    if (!photo?.startsWith("/demo/")) continue
    assert.ok(
      await c.evaluate(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img.naturalWidth
      }, photo),
    )
  }
  console.log("Admin desktop/mobile + demo images OK")
  await a.locator(".nav-item").filter({hasText:"Bản đồ"}).click()
  const overview=a.locator(".map-overview")
  await overview.waitFor()
  assert.deepEqual(await a.locator(".alert-list .depth b").allTextContents(), ["55","48","31","26","14"])
  const allOnMap = () => a.waitForFunction(() => {
    const stage=document.querySelector(".map-stage").getBoundingClientRect()
    const labels=[...document.querySelectorAll(".map-stage .flood-depth-tooltip")]
    return labels.length===5 && labels.every(el=>{
      const r=el.getBoundingClientRect()
      return r.width && r.left>=stage.left && r.right<=stage.right && r.top>=stage.top && r.bottom<=stage.bottom
    })
  }, null, {timeout:4000})
  await allOnMap()
  await a.mouse.move(80,200)
  await a.mouse.down()
  await a.mouse.move(350,200,{steps:10})
  await a.mouse.up()
  await overview.click()
  await allOnMap()
  await a.getByLabel("Thu gọn",{exact:true}).click()
  await a.getByLabel("Mở rộng bảng cảnh báo").click()
  await a.locator(".bottom-panel .filter-row button").nth(1).click()
  await a.getByText("Xem đủ 2/5 điểm",{exact:true}).waitFor()
  assert.ok(await a.locator('.map-sync').isVisible())
  await a.getByLabel('Thu gọn',{exact:true}).click()
  assert.match(await a.locator('.panel-collapsed-summary').innerText(),/Nguy hiểm · 2\/5/)
  await a.locator('.map-clear').click()
  await a.getByLabel('Mở rộng bảng cảnh báo').click()
  await a.getByText('Xem đủ 5 điểm',{exact:true}).waitFor()
  assert.match(await a.locator('.alert-list').innerText(),/nửa bánh xe/)
  await a.locator('.alert-list .alert-card').first().click()
  const detail = a.locator('.detail-drawer')
  await detail.locator('figcaption').getByText(/Ảnh minh họa/).waitFor()
  assert.equal(await detail.locator('img').first().evaluate(img=>getComputedStyle(img).objectFit),'contain')
  assert.equal(await detail.locator('.detail-ttl-banner').count(),1)
  assert.doesNotMatch(await detail.innerText(),/Đếm ngược tự gỡ/)
  await detail.locator('.avoid-link').click()
  assert.match(await a.locator('.avoid-context').innerText(),/Quốc Hương/)
  assert.equal(await a.getByPlaceholder(/Nhập điểm đến/).inputValue(),'')
  assert.equal(await a.getByPlaceholder(/Nhập địa chỉ/).inputValue(),'')
  await a.route(planUrl,route=>route.fulfill({json:plan}))
  await a.getByPlaceholder(/Nhập địa chỉ/).fill('10.788, 106.718')
  await a.getByPlaceholder(/Nhập điểm đến/).fill('10.794, 106.718')
  await a.locator('.route-page form button[type=submit]').click()
  await a.locator('.avoid-context').getByText(/tránh được điểm ngập/).waitFor()
  await a.locator('.avoid-context button').click()
  await a.unroute(planUrl)
  console.log('Filtered counts, sync, impact, photo source, fit, countdown and route handoff OK')
  await a.locator(".nav-item").filter({hasText:"Cảnh báo"}).click()
  assert.deepEqual(await a.locator(".alerts-page .depth b").allTextContents(), ["55","48","31","26","14"])
  console.log("Overview, pan/reset, collapse, filters and public ordering OK")
  await a.locator(".report-label").click()
  await a.getByPlaceholder(/VD: Cầu/).fill("10.788, 106.718")
  await a.getByPlaceholder(/VD: Hẻm/).fill("10.794, 106.718")
  await a
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from(await form.get("photo").arrayBuffer()),
    })
  console.log("Submitting form")
  a.on("response", (r) => {
    if (r.url().includes("/api/"))
      console.log(r.status(), new URL(r.url()).pathname)
  })
  const response = a.waitForResponse(
    (r) => r.url().endsWith("/api/alerts") && r.request().method() === "POST",
    { timeout: 30000 },
  )
  await a.locator(".submit-report").click()
  const created = await (await response).json()
  assert.ok(created.alert)
  images.add(created.alert.photoPublicId)
  await b.locator(".nav-item-mod").click()
  await b.locator(".mod-reject-btn").click()
  await b.getByText("Xác nhận từ chối",{exact:true}).waitFor()
  assert.equal(await b.locator(".mod-approve-btn").count(),0)
  await b.locator(".mod-cancel-confirm-btn").click()
  console.log("Reject confirmation hides approve, cancel restores it")
  await Promise.all([
    b.waitForResponse((r) => r.request().method() === "PATCH" && r.ok()),
    b.getByText(/Duyệt lên bản đồ/).click(),
  ])
  await a.reload({ waitUntil: "domcontentloaded" })
  assert.equal((await api("alerts")).alerts.length, 6)
  await a.locator(".nav-item").filter({ hasText: "Cảnh báo" }).click()
  await a.getByText(created.alert.address, { exact: true }).first().click()
  await a.getByText("Ảnh do người báo cáo gửi",{exact:true}).waitFor()
  await a.getByText("Báo đã hết ngập", { exact: true }).click()
  await Promise.all([
    a.waitForResponse(
      (r) => r.url().endsWith("/clear-report") && r.status() === 201,
    ),
    a.locator(".clearance-form button[type=submit]").click(),
  ])
  await b.getByLabel("Làm mới hàng đợi").click()
  await b.getByText("Báo hết ngập nghi vấn", { exact: true }).first().waitFor()
  await b.getByText(/Xác nhận hết ngập/).click()
  await Promise.all([
    b.waitForResponse((r) => r.request().method() === "PATCH" && r.ok()),
    b.getByText(/Xác nhận gỡ điểm ngập này/).click(),
  ])
  assert.equal((await api("alerts")).alerts.length, 5)
  console.log("UI suspicious + resolution OK")
  await a.reload({ waitUntil: "domcontentloaded" })
  await a.locator(".nav-item").filter({ hasText: "Lộ trình" }).click()
  await a.getByPlaceholder(/Nhập địa chỉ/).fill("10.783, 106.707")
  await a.getByPlaceholder(/Nhập điểm đến/).fill("10.795, 106.723")
  const [routeResponse] = await Promise.all([
    a.waitForResponse((r) => r.url().endsWith("/routes/plan") && r.ok()),
    a.getByText("Tính tuyến và tránh điểm ngập").click(),
  ])
  const trial = await routeResponse.json()
  console.log(
    "Live route",
    trial.recommendedRouteId,
    trial.routes.map((r) => r.riskLevel),
  )
  assert.equal(trial.recommendedRouteId, "detour")
  assert.equal(trial.routes[0].riskLevel, "blocked")
  assert.notEqual(
    trial.routes.find((r) => r.id === "detour").riskLevel,
    "blocked",
  )
  await a
    .getByText(/phút ước tính/)
    .first()
    .waitFor()
  await a
    .getByText(/Tuyến vòng tránh ngập/)
    .first()
    .waitFor()
  await a.locator("img.leaflet-tile-loaded").first().waitFor()
  console.log("Live map + route UI OK")
  assert.deepEqual(errors, [])
  console.log("Edge mobile + desktop OK")
  assert.equal(await expireDueAlertsLazy(new Date(Date.now() + 86400000)), 5)
  assert.equal((await api("alerts")).alerts.length, 0)
  console.log("Expiry OK")
} catch (e) {
  console.log(
    e.name,
    e.message.slice(0, 350),
    e.stack?.split("\n").find((x) => x.includes("qa.mjs")),
  )
  process.exitCode = 1
} finally {
  await browser?.close()
  server?.close()
  if (
    mongoose.connection.readyState === 1 &&
    mongoose.connection.name === dbName
  ) {
    for (const id of await Alert.distinct("photoPublicId"))
      if (id) images.add(id)
    for (const id of images)
      if (id) console.log("Cleanup QA image", (await deleteImage(id)).deleted)
    // temp.stop() removes the isolated MongoDB data directory.
  }
  await mongoose.disconnect()
  await temp.stop()
}
