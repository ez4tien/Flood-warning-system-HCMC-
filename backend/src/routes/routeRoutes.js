import { Router } from 'express'
import { geocode, planRoute } from '../controllers/routeController.js'

const router = Router()

router.get('/geocode', geocode)
router.post('/plan', planRoute)

export default router
