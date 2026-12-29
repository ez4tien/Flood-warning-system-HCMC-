import mongoose from 'mongoose'
import FloodAlert from '../models/FloodAlert.js'
import { expireDueAlertsLazy } from '../services/lifecycleService.js'
import { geocodeQuery, planSafeRoutes } from '../services/routingService.js'

function parseCoordinateInput(value) {
  if (!value || typeof value !== 'object') return null
  const coords = value.coordinate && typeof value.coordinate === 'object' ? value.coordinate : value
  const lat = Number(coords.lat)
  const lng = Number(coords.lng)
  if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null
  }
  return {
    label: value.label ? String(value.label).trim() : `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    coordinate: { lat, lng },
  }
}

async function resolveEndpoint(rawEndpoint, rawQueryField) {
  const direct = parseCoordinateInput(rawEndpoint)
  if (direct) return direct

  const queryText =
    typeof rawEndpoint === 'string' && rawEndpoint.trim()
      ? rawEndpoint.trim()
      : typeof rawQueryField === 'string' && rawQueryField.trim()
        ? rawQueryField.trim()
        : ''

  if (!queryText) return null
  const geocoded = await geocodeQuery(queryText)
  return {
    label: geocoded.label,
    coordinate: geocoded.coordinate,
  }
}

export async function geocode(req, res, next) {
  try {
    const result = await geocodeQuery(req.query.q)
    return res.status(200).json(result)
  } catch (error) {
    return next(error)
  }
}

export async function planRoute(req, res, next) {
  try {
    const origin = await resolveEndpoint(req.body?.origin, req.body?.originQuery)
    const destination = await resolveEndpoint(req.body?.destination, req.body?.destinationQuery)

    if (!origin || !destination) {
      return res.status(400).json({
        error: 'Vui lòng cung cấp đầy đủ điểm đi (origin) và điểm đến (destination).',
      })
    }

    let activeAlerts = []
    if (mongoose.connection.readyState === 1) {
      await expireDueAlertsLazy()
      activeAlerts = await FloodAlert.find({ status: 'active' }).lean()
    }

    const plan = await planSafeRoutes({
      origin: origin.coordinate,
      destination: destination.coordinate,
      activeAlerts,
    })

    return res.status(200).json({
      origin,
      destination,
      ...plan,
    })
  } catch (error) {
    return next(error)
  }
}
