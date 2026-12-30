import { routesApi } from '../../services/api'
import type { PlanRouteApiResponse } from '../../services/api'
import type { Coordinate } from './route-planner'

export type GeocodedPlace = {
  label: string
  coordinate: Coordinate
}

export async function geocodePlace(query: string): Promise<GeocodedPlace> {
  const data = await routesApi.geocode(query)
  return {
    label: data.label,
    coordinate: data.coordinate,
  }
}

export async function planBackendRoutes(params: {
  originQuery?: string
  destinationQuery?: string
  origin?: { label?: string; coordinate: Coordinate }
  destination?: { label?: string; coordinate: Coordinate }
}): Promise<PlanRouteApiResponse> {
  return routesApi.plan(params)
}
