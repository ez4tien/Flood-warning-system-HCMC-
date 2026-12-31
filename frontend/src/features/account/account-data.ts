export type UserRole = 'user' | 'moderator' | 'admin'

export type ContributorStatus = 'verified' | 'unverified' | 'under-review'

export type AccountProfile = {
  id: string
  _id?: string
  displayName: string
  initials: string
  email: string
  role: UserRole
  contributorStatus: ContributorStatus
  alertDistricts: string[]
  createdAt: string
}

export const HCMC_DISTRICTS = [
  'Bình Thạnh',
  'Quận 1',
  'Quận 3',
  'Quận 4',
  'Quận 7',
  'TP. Thủ Đức',
  'Phú Nhuận',
  'Gò Vấp',
  'Tân Bình',
  'Quận 10',
  'Bình Tân',
  'Nhà Bè',
] as const

export function formatMemberSince(createdAt: string | undefined): string {
  if (!createdAt) return 'Thành viên cộng đồng'
  const parsed = new Date(createdAt)
  if (Number.isNaN(parsed.getTime())) return 'Thành viên cộng đồng'
  return `Tham gia ${new Intl.DateTimeFormat('vi-VN', {
    month: 'long',
    year: 'numeric',
  }).format(parsed)}`
}
