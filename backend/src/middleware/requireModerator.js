export function requireModerator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' })
  }

  if (req.user.role !== 'moderator') {
    return res.status(403).json({
      error: 'Chỉ tài khoản Điều phối viên (Moderator) mới có quyền truy cập chức năng này.',
    })
  }

  return next()
}
