import i18n from '@/shared/i18n'
import type { EventForm } from '../eventSchema'

const en = {
  method: 'Split method',
  Equal: 'Split equally',
  Exact: 'Exact amounts',
  Percentage: 'Percentages',
  Proportional: 'Proportional',
  Itemized: 'Itemized',
  refund: 'Itemized splitting is unavailable for refunds.',
  participants: 'Participants',
  countLabel: '{{selected}} of {{total}}',
  select: 'Select all',
  clear: 'Clear all',
  you: 'You',
  amount: 'Amount for {{name}}',
  percentage: 'Percentage for {{name}}',
  weight: 'Original subtotal for {{name}}',
  remaining: 'Remaining',
  over: 'Over by',
  basis: 'Combined subtotals',
  weightsHelp:
    'Enter each person’s subtotal before fees and discounts. The final total is split in the same proportions.',
  switchSplit: 'Entering amounts before adjustments? Switch to Proportional',
  itemHelp:
    'Enter menu prices before fees and discounts. Each person’s share adjusts proportionally to the final total.',
  items: 'Personal items',
  owner: 'Who ordered this?',
  invert: 'Invert selection',
  label: 'Label (optional)',
  price: 'Item price',
  add: 'Add item',
  item: 'Item {{index}}',
  remove: 'Remove item {{index}}',
  remainder: 'Shared remainder',
  shared: 'Shared by',
  advanced: 'Advanced options',
  coverage: 'Who covers each share?',
  coverageHelp: 'A person covering someone else must keep their own share.',
  own: 'Own share',
  covered: 'Covered by {{name}}',
}
const vi: Record<keyof typeof en, string> = {
  method: 'Cách chia',
  Equal: 'Chia đều',
  Exact: 'Theo số tiền',
  Percentage: 'Theo phần trăm',
  Proportional: 'Theo tỷ lệ',
  Itemized: 'Theo từng món',
  refund: 'Không thể chia khoản hoàn tiền theo từng món.',
  participants: 'Người tham gia',
  countLabel: '{{selected}} trên {{total}}',
  select: 'Chọn tất cả',
  clear: 'Bỏ chọn tất cả',
  you: 'Bạn',
  amount: 'Số tiền của {{name}}',
  percentage: 'Phần trăm của {{name}}',
  weight: 'Tạm tính của {{name}}',
  remaining: 'Còn lại',
  over: 'Vượt quá',
  basis: 'Tổng tạm tính',
  weightsHelp:
    'Nhập số tiền của mỗi người trước khi tính phí và giảm giá. Tổng cuối cùng sẽ được chia theo tỷ lệ này.',
  switchSplit: 'Nhập số tiền trước khi điều chỉnh? Chuyển sang chia theo tỷ lệ',
  itemHelp:
    'Nhập giá từng món trước khi tính phí và giảm giá. Phần của mỗi người sẽ được điều chỉnh theo tỷ lệ của tổng cuối cùng.',
  items: 'Món riêng',
  owner: 'Ai gọi món này?',
  invert: 'Đảo lựa chọn',
  label: 'Tên món (tùy chọn)',
  price: 'Giá món',
  add: 'Thêm món',
  item: 'Món {{index}}',
  remove: 'Xóa món {{index}}',
  remainder: 'Phần còn lại chia đều',
  shared: 'Người chia phần còn lại',
  advanced: 'Tùy chọn nâng cao',
  coverage: 'Ai trả thay cho ai?',
  coverageHelp: 'Người trả thay cho người khác phải tự trả phần của mình.',
  own: 'Tự trả',
  covered: '{{name}} trả thay',
}
i18n.addResourceBundle('en', 'split', en)
i18n.addResourceBundle('vi', 'split', vi)

export function splitName(method: EventForm['split']) {
  return i18n.t(method, { ns: 'split' })
}
