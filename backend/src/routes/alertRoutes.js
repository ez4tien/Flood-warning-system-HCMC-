import { Router } from 'express'
import {
  createAlert,
  getMyAlerts,
  listAlerts,
  submitClearanceReport,
} from '../controllers/alertController.js'
import { authenticate } from '../middleware/auth.js'
import { uploadSinglePhoto } from '../middleware/upload.js'

const router = Router()

router.get('/', listAlerts)
router.get('/mine', authenticate, getMyAlerts)
router.post('/', authenticate, uploadSinglePhoto('photo'), createAlert)
router.post('/:id/clear-report', authenticate, uploadSinglePhoto('photo'), submitClearanceReport)

export default router
