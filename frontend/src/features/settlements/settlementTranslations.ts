import i18n from '@/shared/i18n'

const labels = {
  title: ['Settle up', 'Chia tiền'],
  views: ['Settlement views', 'Các chế độ xem chốt sổ'],
  current: ['Current', 'Hiện tại'],
  latest: ['Latest saved', 'Lần chốt gần nhất'],
  preview: ['Preview', 'Bản xem trước'],
  mode: ['Mode', 'Cách tính'],
  Simplified: ['Simplified', 'Rút gọn'],
  Direct: ['Direct', 'Trực tiếp'],
  simplifiedHelp: [
    'Matches the largest outstanding balances across the group. This can change who pays whom and often reduces the number of transfers.',
    'Ghép các số dư còn lại lớn nhất trong nhóm. Cách này có thể đổi người trả, người nhận và thường giảm số lần chuyển tiền.',
  ],
  directHelp: [
    'Matches people within each event, then offsets transfers in opposite directions between each pair.',
    'Ghép các thành viên trong từng sự kiện, rồi bù trừ các khoản chuyển ngược chiều giữa mỗi cặp.',
  ],
  sameBalance: [
    'Both modes keep each person’s net balance the same.',
    'Cả hai cách đều giữ nguyên số dư ròng của từng người.',
  ],
  directNote: [
    'When an event has multiple payers, a fixed matching order determines who pays whom. Other matches can be equally fair.',
    'Khi một sự kiện có nhiều người trả tiền, thứ tự ghép cố định sẽ xác định ai trả cho ai. Các cách ghép khác cũng có thể công bằng như nhau.',
  ],
  transfers: ['Suggested transfers', 'Các khoản chuyển tiền đề xuất'],
  directionLinks: ['<sender/> pays <recipient/>', '<sender/> trả cho <recipient/>'],
  ownName: ['{{name}} (You)', '{{name}} (Bạn)'],
  unknown: ['Member {{id}}', 'Thành viên {{id}}'],
  included: ['Included events ({{count}})', 'Sự kiện được tính ({{count}})'],
  events_one: ['{{count}} event', '{{count}} sự kiện'],
  events_other: ['{{count}} events', '{{count}} sự kiện'],
  transferCount_one: ['{{count}} suggested transfer', '{{count}} khoản chuyển tiền đề xuất'],
  transferCount_other: ['{{count}} suggested transfers', '{{count}} khoản chuyển tiền đề xuất'],
  manage: ['Manage events', 'Quản lý sự kiện'],
  manageHelp: [
    'Checking an event immediately excludes it from everyone’s current balances.',
    'Đánh dấu sự kiện sẽ loại sự kiện đó khỏi số dư hiện tại của tất cả thành viên ngay lập tức.',
  ],
  suggestions: [
    'Suggestions only. No money moves.',
    'Chỉ là đề xuất. Không có giao dịch chuyển tiền.',
  ],
  emptyCurrent: ['No unchecked events to include.', 'Không có sự kiện chưa đánh dấu để tính.'],
  emptyTransfers: ['No transfers are suggested.', 'Không có khoản chuyển tiền nào được đề xuất.'],
  zeroFinalise: [
    'You can still finalise to account for these events.',
    'Bạn vẫn có thể chốt sổ để ghi nhận các sự kiện này.',
  ],
  emptyLatest: ['No settlement has been saved yet.', 'Chưa có lần chốt sổ nào được lưu.'],
  savedAt: ['Saved {{date}}', 'Đã lưu lúc {{date}}'],
  finalise: ['Finalise', 'Chốt sổ'],
  confirm: ['Save settlement', 'Lưu lần chốt sổ'],
  confirmTitle: ['Finalise settlement?', 'Chốt sổ nhóm?'],
  reviewedMode: ['Mode: {{mode}}', 'Cách tính: {{mode}}'],
  replacement: [
    'This replaces the previous saved result, if there is one.',
    'Thao tác này sẽ thay thế kết quả đã lưu trước đó, nếu có.',
  ],
  finaliseEffect: [
    'The included events will leave current balances. Saving does not confirm payment.',
    'Các sự kiện được tính sẽ không còn nằm trong số dư hiện tại. Việc lưu không xác nhận đã thanh toán.',
  ],
  changed: [
    'The preview changed or has no events left. Review the current result before finalising again.',
    'Bản xem trước đã thay đổi hoặc không còn sự kiện. Hãy xem lại kết quả hiện tại trước khi chốt sổ lần nữa.',
  ],
  forbidden: [
    'Only the group creator can finalise. Group permissions have been refreshed.',
    'Chỉ chủ nhóm mới có thể chốt sổ. Quyền của nhóm đã được cập nhật.',
  ],
  reconciliation: [
    'Review the previous currency and opening events with the group creator before settling up.',
    'Hãy cùng chủ nhóm kiểm tra tiền tệ cũ và các sự kiện đầu kỳ trước khi chốt sổ.',
  ],
  currentError: ['Could not load the current preview.', 'Không thể tải bản xem trước hiện tại.'],
  latestError: ['Could not load the latest saved result.', 'Không thể tải kết quả lưu gần nhất.'],
  gone: ['This group is no longer available to you.', 'Bạn không còn truy cập được nhóm này.'],
  saveError: ['Could not save the settlement.', 'Không thể lưu lần chốt sổ.'],
  uncertain: [
    'We could not confirm whether the settlement was saved. Check Latest saved before trying again.',
    'Chưa xác định được lần chốt sổ đã được lưu chưa. Hãy kiểm tra Lần chốt gần nhất trước khi thử lại.',
  ],
  reviewedLatest: ['I checked the latest saved result', 'Tôi đã kiểm tra kết quả lưu gần nhất'],
  offline: ['Connect to the internet to finalise.', 'Hãy kết nối internet để chốt sổ.'],
}

for (const [index, language] of ['en', 'vi'].entries()) {
  i18n.addResourceBundle(
    language,
    'settlements',
    Object.fromEntries(
      Object.entries(labels).map(([key, translations]) => [key, translations[index]]),
    ),
  )
}
