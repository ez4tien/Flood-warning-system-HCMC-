export function requireModerator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' })
  }

  if (!['moderator', 'admin'].includes(req.user.role)) {
    return res.status(403).json({
      error: 'Cần quyền kiểm duyệt viên hoặc quản trị viên.',
    })
  }

  return next()
}
