import { Router } from 'express'
import {
  getModerationQueue,
  moderateAlert,
  moderateClearance,
} from '../controllers/moderationController.js'
import { authenticate } from '../middleware/auth.js'
import { requireModerator } from '../middleware/requireModerator.js'

const router = Router()

router.use(authenticate, requireModerator)

router.get('/queue', getModerationQueue)
router.patch('/alerts/:id', moderateAlert)
router.patch('/clearances/:id', moderateClearance)

export default router
