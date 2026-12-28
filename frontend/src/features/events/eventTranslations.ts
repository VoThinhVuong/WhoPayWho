import i18n from '@/shared/i18n'
const labels = {
  expenseCurrency: ['Expense currency', 'Tiền tệ của sự kiện'],
  rateChanged: [
    'This rate changed or was removed. Review the currency and amounts before saving.',
    'Tỷ giá đã thay đổi hoặc bị xóa. Kiểm tra lại tiền tệ và số tiền trước khi lưu.',
  ],
  acceptRate: ['Use updated rate', 'Dùng tỷ giá mới'],
  refreshRates: ['Refresh rates', 'Tải lại tỷ giá'],
  item_people: ['Select at least one person for this item.', 'Chọn ít nhất một người cho món này.'],
  new: ['Add event', 'Thêm sự kiện'],
  edit: ['Edit event', 'Sửa sự kiện'],
  duplicate: ['Duplicate event', 'Sao chép sự kiện'],
  save: ['Save event', 'Lưu sự kiện'],
  cancel: ['Cancel', 'Hủy'],
  pending: ['Calculating shares…', 'Đang tính phần chia…'],
  uncertain: [
    'Check the group to see whether this event was saved before trying again.',
    'Hãy kiểm tra xem sự kiện đã được lưu trong nhóm chưa trước khi thử lại.',
  ],
  locked: [
    'This event is checked. The creator must uncheck it before editing.',
    'Sự kiện đã được đánh dấu. Chủ nhóm cần bỏ đánh dấu trước khi sửa.',
  ],
  shares: ['Individual shares', 'Phần chia từng người'],
  paid: ['Paid', 'Đã trả'],
  received: ['Received', 'Đã nhận'],
  share: ['Share', 'Phần chia'],
  net: ['Net change', 'Thay đổi số dư'],
  cover: ['{{name}} is covered by {{by}}', '{{by}} trả thay {{name}}'],
  title: ['Enter an event name.', 'Nhập tên sự kiện.'],
  date: ['Choose a valid date.', 'Chọn ngày hợp lệ.'],
  total: ['Enter a positive total in {{currency}}.', 'Nhập tổng số tiền dương bằng {{currency}}.'],
  required: ['Complete this field.', 'Điền thông tin này.'],
  participants: ['Select at least one participant.', 'Chọn ít nhất một người tham gia.'],
  currency_precision: [
    'Enter nonnegative amounts in {{currency}} ({{places}} decimal places).',
    'Nhập số tiền không âm bằng {{currency}} ({{places}} chữ số thập phân).',
  ],
  unknown_member: ['Choose a current group member.', 'Chọn thành viên hiện tại của nhóm.'],
  payment_sign: [
    'Enter a positive amount for each payment.',
    'Nhập số tiền dương cho mỗi khoản thanh toán.',
  ],
  duplicate_payer: [
    'Choose a different member for each payment.',
    'Chọn thành viên khác nhau cho từng khoản thanh toán.',
  ],
  payment_sum: [
    'Payments must add up to the total.',
    'Các khoản thanh toán phải cộng lại bằng tổng tiền.',
  ],
  percentage_precision: [
    'Enter percentages with up to two decimal places.',
    'Nhập tỷ lệ với tối đa hai chữ số thập phân.',
  ],
  duplicate_participant: ['Select each person only once.', 'Chỉ chọn mỗi người một lần.'],
  unexpected_value: [
    'Clear individual amounts for this method.',
    'Xóa số tiền riêng khi dùng cách chia này.',
  ],
  exact_sum: ['Shares must add up to the total.', 'Các phần chia phải cộng lại bằng tổng tiền.'],
  negative_value: ['Use zero or a positive number.', 'Nhập số không hoặc số dương.'],
  percentage_sum: ['Percentages must add up to 100%.', 'Tổng tỷ lệ phải bằng 100%.'],
  proportional_sum: [
    'Enter at least one positive subtotal.',
    'Nhập ít nhất một số tiền ban đầu lớn hơn 0.',
  ],
  unexpected_items: [
    'Use itemized splitting for personal items.',
    'Chọn chia theo món để nhập món riêng.',
  ],
  self_cover: ['Choose someone else to cover this share.', 'Chọn người khác trả thay.'],
  cover_chain: [
    'Someone who is covered cannot cover another person.',
    'Người được trả thay không thể trả thay người khác.',
  ],
  itemized_refund: [
    'Choose another split for a refund.',
    'Chọn cách chia khác cho khoản hoàn tiền.',
  ],
  subtotal_sum: [
    'Individual subtotals must add up to the original total.',
    'Tổng các phần tạm tính phải bằng tổng tiền ban đầu.',
  ],
  subtotal: ['Enter a positive original subtotal.', 'Nhập tổng tiền ban đầu lớn hơn 0.'],
  positive_amount: ['Enter a positive item amount.', 'Nhập giá tiền món lớn hơn 0.'],
  items_exceed_subtotal: [
    'Items exceed the original subtotal.',
    'Tổng tiền các món vượt quá tổng tiền ban đầu.',
  ],
  remainder_participants: [
    'Select someone to share the remainder.',
    'Chọn người chia phần còn lại.',
  ],
  invalid_array: [
    'Review payments, participants and items.',
    'Kiểm tra khoản thanh toán, người tham gia và các món.',
  ],
  amount_limit: ['Enter a smaller amount.', 'Nhập số tiền nhỏ hơn.'],
  item: ['Item {{n}}', 'Món {{n}}'],
}
const messages = { ...labels, nonzero_total: labels.total, exact_sign: labels.negative_value }
;['en', 'vi'].forEach((lang, index) =>
  i18n.addResourceBundle(
    lang,
    'events',
    Object.fromEntries(Object.entries(messages).map(([key, pair]) => [key, pair[index]])),
  ),
)
