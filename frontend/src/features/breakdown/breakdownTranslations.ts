import i18n from '@/shared/i18n'

const labels = {
  title: ['Balance breakdown', 'Chi tiết số dư'],
  views: ['Breakdown views', 'Các chế độ xem chi tiết số dư'],
  member: ['Member', 'Thành viên'],
  ownOwe: ['You owe', 'Bạn cần trả'],
  ownOwed: ['You are owed', 'Bạn được nhận'],
  ownZero: ['Your net balance is zero', 'Số dư ròng của bạn bằng 0'],
  owe: ['{{name}} owes', '{{name}} cần trả'],
  owed: ['{{name}} is owed', '{{name}} được nhận'],
  zero: ['{{name}} has a zero net balance', 'Số dư ròng của {{name}} bằng 0'],
  timeline: ['Balance changes', 'Thay đổi số dư'],
  running: ['Balance', 'Số dư'],
  plus: ['Positive {{amount}}', 'Dương {{amount}}'],
  minus: ['Negative {{amount}}', 'Âm {{amount}}'],
  arithmetic: [
    'Each change is the amount paid minus the share this member bears, including any covered shares.',
    'Mỗi thay đổi bằng số tiền đã trả trừ phần thành viên này chịu, gồm cả các phần trả hộ.',
  ],
  empty: ['No events affect this member.', 'Không có sự kiện nào ảnh hưởng đến thành viên này.'],
  offset: ['These events leave a net balance of zero.', 'Tổng thay đổi từ các sự kiện này bằng 0.'],
  absent: [
    'This member was absent from the saved result. Choose a member who was included.',
    'Thành viên này không có trong kết quả đã lưu. Hãy chọn một thành viên có trong kết quả.',
  ],
  missingMember: [
    'This member is unavailable in the current group.',
    'Thành viên này không có trong nhóm hiện tại.',
  ],
  missingEvent: [
    'This event is unavailable in the saved result.',
    'Sự kiện này không có trong kết quả đã lưu.',
  ],
  replaced: [
    'A newer settlement replaced the result you were viewing.',
    'Một lần chốt sổ mới hơn đã thay thế kết quả bạn đang xem.',
  ],
  showLatest: ['Open the latest breakdown', 'Mở chi tiết lần chốt gần nhất'],
  stale: [
    'The group changed while this breakdown was loading. Refresh to see the current calculation.',
    'Nhóm đã thay đổi khi đang tải chi tiết số dư. Hãy làm mới để xem kết quả hiện tại.',
  ],
  seeTransfers: ['See transfers', 'Xem các khoản chuyển tiền'],
  mine: ['My breakdown', 'Chi tiết số dư của tôi'],
  outgoing: ['You pay {{name}}', 'Bạn trả cho {{name}}'],
  incoming: ['You receive from {{name}}', 'Bạn nhận từ {{name}}'],
  outgoingNamed: ['{{member}} pays {{name}}', '{{member}} trả cho {{name}}'],
  incomingNamed: ['{{member}} receives from {{name}}', '{{member}} nhận từ {{name}}'],
  redirectedPayer: [
    'Simplified can send your payment to someone who did not pay for you. Your net balance stays the same.',
    'Cách rút gọn có thể chuyển khoản bạn trả đến người không trả hộ bạn. Số dư ròng của bạn giữ nguyên.',
  ],
  redirectedRecipient: [
    'Simplified can match you with someone you did not pay for. Your net balance stays the same.',
    'Cách rút gọn có thể ghép bạn với người mà bạn không trả hộ. Số dư ròng của bạn giữ nguyên.',
  ],
  redirectedPayerNamed: [
    'Simplified can send {{member}}’s payment to someone who did not pay for {{member}}. Their net balance stays the same.',
    'Cách rút gọn có thể chuyển khoản {{member}} trả đến người không trả hộ {{member}}. Số dư ròng của thành viên này giữ nguyên.',
  ],
  redirectedRecipientNamed: [
    'Simplified can match {{member}} with someone they did not pay for. Their net balance stays the same.',
    'Cách rút gọn có thể ghép {{member}} với người mà thành viên này không trả hộ. Số dư ròng của thành viên này giữ nguyên.',
  ],
}

for (const [index, language] of ['en', 'vi'].entries()) {
  i18n.addResourceBundle(
    language,
    'breakdown',
    Object.fromEntries(
      Object.entries(labels).map(([key, translations]) => [key, translations[index]]),
    ),
  )
}
