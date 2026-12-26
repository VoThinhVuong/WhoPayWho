import i18n from '@/shared/i18n'

const labels = {
  calculation: ['Balance change for {{member}}', 'Thay đổi số dư của {{member}}'],
  costMath: [
    'Paid minus the effective share gives the balance change.',
    'Số tiền đã trả trừ phần thực chịu cho biết mức thay đổi số dư.',
  ],
  refundMath: [
    'Refunds are negative amounts. Subtract the signed effective share from the signed amount received to get the balance change.',
    'Các khoản hoàn tiền mang dấu âm. Lấy số tiền đã nhận trừ phần thực chịu, giữ nguyên dấu của cả hai, để tính mức thay đổi số dư.',
  ],
  received: ['Received', 'Đã nhận'],
  paid: ['Paid', 'Đã trả'],
  share: ['Effective share after coverage', 'Phần thực chịu sau khi trả thay'],
  change: ['Balance change', 'Thay đổi số dư'],
  balance: ['Balance after this event', 'Số dư sau sự kiện này'],
  stale: [
    'The group’s balances have changed. Refresh the breakdown before reviewing this event.',
    'Số dư của nhóm đã thay đổi. Hãy làm mới chi tiết số dư trước khi xem lại sự kiện này.',
  ],
  refresh: ['Refresh breakdown', 'Làm mới chi tiết số dư'],
  replaced: [
    'A newer saved result has replaced this settlement.',
    'Lần chốt sổ này đã được thay bằng kết quả mới hơn.',
  ],
  openLatest: ['Open latest breakdown', 'Mở chi tiết số dư đã lưu gần nhất'],
  absent: [
    'This member was absent from the latest saved result.',
    'Thành viên này không có trong kết quả lưu gần nhất.',
  ],
  missingEvent: [
    'This event is unavailable for this member in the latest saved result.',
    'Không có sự kiện này cho thành viên này trong kết quả lưu gần nhất.',
  ],
}

for (const [index, language] of ['en', 'vi'].entries()) {
  i18n.addResourceBundle(
    language,
    'eventBreakdown',
    Object.fromEntries(
      Object.entries(labels).map(([key, translations]) => [key, translations[index]]),
    ),
  )
}
