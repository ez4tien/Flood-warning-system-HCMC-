import FloodAlert, { computeSeverity, defaultTitleBySeverity, DEFAULT_TTL_BY_ROAD_TYPE } from '../models/FloodAlert.js'

const SAMPLE_FLOOD_ALERTS = [
  {
    demoKey: 'nguyen-huu-canh',
    startLocation: 'Cầu vượt Nguyễn Hữu Cảnh',
    endLocation: 'Hẻm Vạn Khoa',
    address: 'Đường Nguyễn Hữu Cảnh, Bình Thạnh',
    roadType: 'major',
    depthCm: 48,
    note: 'Gần chân cầu Thủ Thiêm, nước ngập qua nửa bánh xe máy, nhiều xe chết máy.',
    lat: 10.790836,
    lng: 106.718254,
    path: [
      { lat: 10.788788, lng: 106.718103 },
      { lat: 10.78886, lng: 106.718404 },
      { lat: 10.789062, lng: 106.718286 },
      { lat: 10.789237, lng: 106.718184 },
      { lat: 10.789275, lng: 106.718162 },
      { lat: 10.789483, lng: 106.718041 },
      { lat: 10.789614, lng: 106.717963 },
      { lat: 10.789995, lng: 106.717738 },
      { lat: 10.790062, lng: 106.717804 },
      { lat: 10.790167, lng: 106.717896 },
      { lat: 10.790259, lng: 106.71796 },
      { lat: 10.790408, lng: 106.718059 },
      { lat: 10.790636, lng: 106.718179 },
      { lat: 10.790836, lng: 106.718254 },
      { lat: 10.791026, lng: 106.718306 },
      { lat: 10.7912, lng: 106.718325 },
      { lat: 10.791269, lng: 106.718328 },
      { lat: 10.791431, lng: 106.718343 },
      { lat: 10.791564, lng: 106.718346 },
      { lat: 10.791973, lng: 106.718356 },
      { lat: 10.792784, lng: 106.718379 },
    ],
  },
  {
    demoKey: 'ung-van-khiem',
    startLocation: 'Giao lộ Ung Văn Khiêm – D2',
    endLocation: 'Tân Cảng',
    address: 'Ung Văn Khiêm, Bình Thạnh',
    roadType: 'standard',
    depthCm: 31,
    note: 'Gần ngã tư Đài Liệt Sĩ, nước chảy xiết, xe di chuyển chậm.',
    lat: 10.806293,
    lng: 106.716054,
    path: [
      { lat: 10.803295, lng: 106.71583 },
      { lat: 10.804326, lng: 106.715886 },
      { lat: 10.80539, lng: 106.715938 },
      { lat: 10.805849, lng: 106.715969 },
      { lat: 10.806293, lng: 106.716054 },
      { lat: 10.806807, lng: 106.716159 },
      { lat: 10.807628, lng: 106.716367 },
      { lat: 10.808246, lng: 106.71655 },
    ],
  },
  {
    demoKey: 'xo-viet-nghe-tinh',
    startLocation: 'Ngã tư Hàng Xanh',
    endLocation: 'Cầu Sơn',
    address: 'Xô Viết Nghệ Tĩnh, Bình Thạnh',
    roadType: 'major',
    depthCm: 26,
    note: 'Gần Hàng Xanh, ngập cục bộ làn xe máy, nên chọn tuyến tránh.',
    lat: 10.798618,
    lng: 106.711091,
    path: [
      { lat: 10.796003, lng: 106.71024 },
      { lat: 10.796315, lng: 106.710368 },
      { lat: 10.796643, lng: 106.710495 },
      { lat: 10.796981, lng: 106.710628 },
      { lat: 10.797381, lng: 106.710784 },
      { lat: 10.79779, lng: 106.710899 },
      { lat: 10.798323, lng: 106.71104 },
      { lat: 10.798618, lng: 106.711091 },
      { lat: 10.798807, lng: 106.711109 },
      { lat: 10.799392, lng: 106.711163 },
      { lat: 10.799871, lng: 106.71122 },
      { lat: 10.800109, lng: 106.711241 },
      { lat: 10.800442, lng: 106.711285 },
      { lat: 10.80076, lng: 106.711316 },
      { lat: 10.80081, lng: 106.71132 },
    ],
  },
  {
    demoKey: 'quoc-huong', address: 'Đường Quốc Hương, Thảo Điền, TP. Thủ Đức',
    lat: 10.80565, lng: 106.7335, depthCm: 55, roadType: 'standard',
    note: 'Triều cường kết hợp mưa lớn, xe gầm thấp không qua được.',
  },
  {
    demoKey: 'bach-dang', address: 'Hẻm 118 Bạch Đằng, Bình Thạnh',
    lat: 10.80444, lng: 106.70512, depthCm: 14, roadType: 'alley',
    note: 'Nước ngập nhẹ mặt hẻm, xe vẫn lưu thông chậm được.',
  },
  {
    demoKey: 'huynh-tan-phat', address: 'Đường Huỳnh Tấn Phát, Quận 7',
    lat: 10.7383, lng: 106.7298, depthCm: 42, roadType: 'major',
    status: 'pending', age: 15, score: 91, note: 'Nước dâng cao ở cả hai làn đường.',
  },
  {
    demoKey: 'dien-bien-phu', address: 'Đường Điện Biên Phủ, Bình Thạnh',
    lat: 10.8001, lng: 106.7125, depthCm: 18, roadType: 'major',
    status: 'pending', age: 4, score: 58, note: 'Cần đối chiếu vị trí và độ sâu.',
  },
  {
    demoKey: 'le-quang-dinh', address: 'Lê Quang Định, Bình Thạnh',
    lat: 10.8071, lng: 106.6956, depthCm: 31, roadType: 'standard',
    status: 'expired', age: 180,
  },
  {
    demoKey: 'phan-dang-luu', address: 'Phan Đăng Lưu, Bình Thạnh',
    lat: 10.803, lng: 106.6907, depthCm: 14, roadType: 'major',
    status: 'expired', age: 240,
  },
]

export async function refreshDemoAlerts(communityUser, moderator, now = new Date()) {
  const docs = SAMPLE_FLOOD_ALERTS.map(({ age = 6, score = 92, status = 'active', ...sample }) => {
    const ttlMinutes = DEFAULT_TTL_BY_ROAD_TYPE[sample.roadType]
    const createdAt = new Date(now.getTime() - age * 60_000)
    const approvedAt = status === 'pending' ? null : new Date(createdAt.getTime() + 60_000)
    const severity = computeSeverity(sample.depthCm)
    return new FloodAlert({
      ...sample, severity, status, createdAt, approvedAt, ttlMinutes,
      title: defaultTitleBySeverity(severity),
      photoUrl: '/demo/flood-' + sample.depthCm + '.svg',
      userId: communityUser._id,
      gpsLocation: { lat: sample.lat, lng: sample.lng, label: sample.address },
      reportedAtLocal: createdAt.toISOString(),
      aiCheck: {
        score,
        flags: score < 60 ? ['GPS_DISTANCE_MISMATCH'] : [],
        summary: score < 60 ? 'Mô phỏng lệch GPS, cần đối chiếu.' : 'Điểm minh họa cho bản demo.',
        checkedAt: createdAt,
      },
      expiresAt: approvedAt && new Date(approvedAt.getTime() + ttlMinutes * 60_000),
      moderatedBy: approvedAt ? moderator._id : null,
      moderationNote: approvedAt ? 'Dữ liệu mẫu TP.HCM.' : '',
    })
  })
  for (const doc of docs) await doc.validate()
  for (const doc of docs) {
    const data = doc.toObject()
    delete data._id
    // Migrate only legacy seed records, never a community report at the same location.
    const legacy = {
      demoKey: { $exists: false }, lat: data.lat, lng: data.lng,
      moderationNote: { $in: ['Đã xác minh dữ liệu khởi tạo hệ thống.', 'Dữ liệu mẫu Bình Thạnh.'] },
    }
    await FloodAlert.updateOne(
      { userId: data.userId, photoPublicId: null, $or: [{ demoKey: data.demoKey }, legacy] },
      { $set: data }, { upsert: true, runValidators: true },
    )
  }
  return docs.length
}
