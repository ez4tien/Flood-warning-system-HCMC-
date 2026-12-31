import test from 'node:test'
import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import mongoose from 'mongoose'
import FloodAlert from '../src/models/FloodAlert.js'
import ClearanceReport from '../src/models/ClearanceReport.js'
import { getModerationQueue } from '../src/controllers/moderationController.js'
import { refreshDemoAlerts } from '../src/scripts/demoAlerts.js'
import { evaluateClearanceReport } from '../src/services/aiCheckService.js'
import { geocodeQuery, planSafeRoutes } from '../src/services/routingService.js'
import { chooseRecommendedRoute } from '../../frontend/src/features/routes/route-planner.ts'

test('GPS input resolves locally and rejects invalid latitude', async t => {
  const fetchMock = t.mock.method(globalThis, 'fetch', assert.fail)
  assert.deepEqual((await geocodeQuery('10.783, 106.707')).coordinate, { lat: 10.783, lng: 106.707 })
  await assert.rejects(geocodeQuery('91, 106'), { statusCode: 400 })
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('OSRM waypoint failure preserves the original blocked route', async t => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async url => {
    if (url.split(';').length > 2) throw new Error('unavailable')
    return Response.json({ code: 'Ok', routes: [{
      distance: 2200, duration: 300, geometry: { coordinates: [[106.71,10.79],[106.73,10.79]] },
    }] })
  })
  const result = await planSafeRoutes({
    origin: { lat: 10.79, lng: 106.71 }, destination: { lat: 10.79, lng: 106.73 },
    activeAlerts: [{ lat: 10.79, lng: 106.72, severity: 'critical', depthCm: 48 }],
  })
  assert.equal(fetchMock.mock.callCount(), 2)
  assert.equal(result.fallback, false)
  assert.equal(result.routes[0].riskLevel, 'blocked')
  assert.equal(result.recommendedRouteId, 'live-1')
})

test('moderation queue interleaves pending alerts and clearances by time', async t => {
  for (const [model, times] of [[FloodAlert, [1, 3]], [ClearanceReport, [2]]]) {
    t.mock.method(model, 'find', filter => {
      assert.deepEqual(filter, { status: 'pending' })
      return {
        populate() { return this },
        sort(order) {
          assert.deepEqual(order, { createdAt: 1 })
          return times.map(ms => ({ createdAt: new Date(ms) }))
        },
      }
    })
  }
  const result = await getModerationQueue({}, {
    status(code) { assert.equal(code, 200); return this },
    json(body) { return body },
  }, assert.fail)
  assert.deepEqual(result.queue.map(entry => entry.queueType), ['alert', 'clearance', 'alert'])
})

test('refresh only demo records and keep their TTL relative to approval', async t => {
  const user = { _id: new mongoose.Types.ObjectId() }
  const mod = { _id: new mongoose.Types.ObjectId() }
  const original = { userId: user._id, lat: 10.790836, lng: 106.718254, moderationNote: 'real' }
  const legacy = { ...original, moderationNote: 'Đã xác minh dữ liệu khởi tạo hệ thống.' }
  const rows = [original, legacy]
  t.mock.method(FloodAlert.collection, 'updateOne', async (filter, update, options) => {
    assert.equal(options.upsert, true)
    const row = rows.find(item => item.userId.equals(filter.userId)
      && (item.demoKey === filter.$or[0].demoKey ||
        (!item.demoKey && item.lat === filter.$or[1].lat && item.lng === filter.$or[1].lng
          && filter.$or[1].moderationNote.$in.includes(item.moderationNote))))
    if (row) Object.assign(row, update.$set)
    else rows.push(update.$set)
    return { acknowledged: true }
  })
  const now = new Date()
  await refreshDemoAlerts(user, mod, new Date(+now - 86400000))
  await refreshDemoAlerts(user, mod, now)
  assert.equal(rows.length, 10)
  assert.equal(original.moderationNote, 'real')
  assert.equal(legacy.status, 'active')
  for (const row of rows.slice(1)) {
    if (row.status === 'pending') {
      assert.equal(row.expiresAt, null)
      assert.equal(now - row.createdAt, (row.depthCm === 42 ? 15 : 4) * 60000)
    } else {
      assert.equal(row.expiresAt > now, row.status === 'active')
      assert.equal(row.expiresAt - row.approvedAt, row.ttlMinutes * 60000)
    }
    await access(new URL('../../frontend/public' + row.photoUrl, import.meta.url))
  }
})

test('deep water clearance requires review before 30 minutes', () => {
  const alert = { depthCm: 48, approvedAt: new Date(0) }
  for (const minutes of [1, 15, 29, 30]) {
    const check = evaluateClearanceReport({ alert, hasPhoto: true, now: new Date(minutes * 60000) })
    assert.equal(check.suspicious, minutes < 30)
  }
})

test('API and UI prefer a longer clear route over a critical crossing', async t => {
  const origin = { lat: 10.79, lng: 106.71 }
  const destination = { lat: 10.79, lng: 106.73 }
  const activeAlerts = [{ severity: 'critical', depthCm: 48,
    path: [{ lat: 10.789, lng: 106.72 }, { lat: 10.791, lng: 106.72 }] }]
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'Ok', routes: [
    { distance: 2200, duration: 300, geometry: { coordinates: [[106.71,10.79],[106.73,10.79]] } },
    { distance: 3000, duration: 480, geometry: { coordinates: [[106.71,10.79],[106.72,10.797],[106.73,10.79]] } },
  ] }))
  const result = await planSafeRoutes({ origin, destination, activeAlerts })
  assert.equal(result.fallback, false)
  assert.deepEqual(result.routes.map(r => r.riskLevel), ['blocked', 'clear'])
  assert.equal(result.recommendedRouteId, 'live-2')
  assert.equal(chooseRecommendedRoute(result.routes, activeAlerts).id, 'live-2')
})
