import '../members/members.css'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation } from '@tanstack/react-query'
import { ApiError, groupApi } from '@/shared/api'
import { refreshGroups } from '@/shared/queries'
import { rateLabel, type Rate } from '@/shared/currency'
import { useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import { Button } from '@/shared/ui'
import { errorMessage } from '@/shared/i18n'

const blank: Rate = { code: '', name: '', symbol: '', decimalPlaces: 2, quantity: 1, vndRate: '' }
type Draft = { expected: Rate | null; value: Rate; removing?: boolean }

export function CurrencySettings({ id, rates }: { id: string; rates: Rate[] }) {
  const { i18n } = useTranslation()
  const vi = i18n.language.startsWith('vi')
  const label = (en: string, vn: string) => (vi ? vn : en)
  const allowed = useServerActionsAllowed()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [search, setSearch] = useState('')
  useUpdateBlocker(!!draft)
  const catalog = useMemo(() => {
    const names = new Intl.DisplayNames([vi ? 'vi' : 'en'], { type: 'currency' })
    return Intl.supportedValuesOf('currency')
      .filter((code) => code !== 'VND')
      .map((code) => ({ code, name: names.of(code) ?? code }))
  }, [vi])
  const save = useMutation({
    mutationFn: ({ expected, value, removing }: Draft) =>
      groupApi(id).changeRate(value.code, { expected, replacement: removing ? null : value }),
    retry: false,
    onSuccess: () => setDraft(null),
    onSettled: () => refreshGroups(),
  })
  function open(next: Draft | null) {
    save.reset()
    setSearch('')
    setDraft(next)
  }
  const value = draft?.value
  const update = (fields: Partial<Rate>) =>
    draft && setDraft({ ...draft, value: { ...draft.value, ...fields } })
  const duplicate = value && !draft?.expected && rates.some((r) => r.code === value.code)
  const edit = label('Edit', 'Sửa')
  const remove = label('Remove', 'Xóa')
  return (
    <section className="my-6 grid gap-3 border-t pt-5">
      <h2>{label('Currencies & exchange rates', 'Tiền tệ và tỷ giá')}</h2>
      <p className="text-sm">
        {label(
          'Anyone in this group can set rates. Saved events keep their original rates.',
          'Mọi thành viên đều có thể đặt tỷ giá. Sự kiện đã lưu vẫn giữ tỷ giá ban đầu.',
        )}
      </p>
      {rates.map((rate) => (
        <div
          key={rate.code}
          className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--paper)] p-3"
        >
          <div className="min-w-0 flex-1 break-words">
            <strong>
              {rate.symbol} · {rate.name}
            </strong>
            <p>{rateLabel(rate)}</p>
          </div>
          {!draft && (
            <>
              <Button
                variant="ghost"
                aria-label={edit + ' ' + rate.code}
                onClick={() => open({ expected: rate, value: rate })}
              >
                {edit}
              </Button>
              <Button
                variant="ghost"
                aria-label={remove + ' ' + rate.code}
                onClick={() => open({ expected: rate, value: rate, removing: true })}
              >
                {remove}
              </Button>
            </>
          )}
        </div>
      ))}
      {!draft && (
        <Button variant="secondary" onClick={() => open({ expected: null, value: blank })}>
          + {label('Add currency', 'Thêm tiền tệ')}
        </Button>
      )}
      {draft && value && (
        <form
          className="gm-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (allowed && !duplicate && !save.isPending) save.mutate(draft)
          }}
        >
          <fieldset className="gm-form" disabled={save.isPending}>
            {draft.removing ? (
              <p>
                {label(
                  'Remove this currency for new events?',
                  'Xóa tiền tệ này cho các sự kiện mới?',
                )}{' '}
                <strong>{value.code}</strong>
              </p>
            ) : (
              <>
                {!draft.expected && (
                  <>
                    <label>
                      {label('Search currencies', 'Tìm tiền tệ')}
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label={label('Standard currencies', 'Tiền tệ tiêu chuẩn')}
                      value={catalog.some((r) => r.code === value.code) ? value.code : ''}
                      onChange={(e) => {
                        const code = e.target.value
                        if (!code) return update(blank)
                        const fmt = new Intl.NumberFormat('en-US', {
                          style: 'currency',
                          currency: code,
                          currencyDisplay: 'narrowSymbol',
                        })
                        update({
                          ...blank,
                          code,
                          name: catalog.find((r) => r.code === code)!.name,
                          symbol:
                            fmt.formatToParts(1).find((p) => p.type === 'currency')?.value ?? code,
                          decimalPlaces: fmt.resolvedOptions().maximumFractionDigits ?? 2,
                        })
                      }}
                    >
                      <option value="">
                        {label(
                          'Choose a currency or fill in the fields below',
                          'Chọn tiền tệ hoặc tự nhập bên dưới',
                        )}
                      </option>
                      {catalog
                        .filter(
                          (r) =>
                            (r.code + ' ' + r.name)
                              .toLowerCase()
                              .includes(search.trim().toLowerCase()) &&
                            !rates.some((v) => v.code === r.code),
                        )
                        .map((r) => (
                          <option key={r.code} value={r.code}>
                            {r.code} · {r.name}
                          </option>
                        ))}
                    </select>
                  </>
                )}
                <label>
                  {label('Currency code', 'Mã tiền tệ')}
                  <input
                    required
                    pattern="[A-Z]{2,8}"
                    maxLength={8}
                    readOnly={!!draft.expected}
                    value={value.code}
                    onChange={(e) => update({ code: e.target.value.toUpperCase() })}
                  />
                </label>
                {(duplicate || value.code === 'VND') && (
                  <p role="alert">
                    {label('This code is already in use.', 'Mã này đã được sử dụng.')}
                  </p>
                )}
                <label>
                  {label('Currency name', 'Tên tiền tệ')}
                  <input
                    required
                    maxLength={64}
                    value={value.name}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    {label('Symbol', 'Ký hiệu')}
                    <input
                      required
                      maxLength={12}
                      value={value.symbol}
                      onChange={(e) => update({ symbol: e.target.value })}
                    />
                  </label>
                  <label>
                    {label('Decimal places', 'Số chữ số thập phân')}
                    <input
                      type="number"
                      required
                      min={0}
                      max={4}
                      value={value.decimalPlaces}
                      onChange={(e) => update({ decimalPlaces: e.target.value })}
                    />
                  </label>
                  <label>
                    {label('Quantity', 'Số lượng')} {value.code}
                    <input
                      type="number"
                      required
                      min={1}
                      max={1000000}
                      value={value.quantity}
                      onChange={(e) => update({ quantity: e.target.value })}
                    />
                  </label>
                  <label>
                    {label('Value in VND', 'Giá trị VND')}
                    <input
                      type="number"
                      inputMode="decimal"
                      required
                      min="0.00000001"
                      max={1000000000}
                      step="0.00000001"
                      value={value.vndRate}
                      onChange={(e) => update({ vndRate: e.target.value })}
                    />
                  </label>
                </div>
                {Number(value.vndRate) > 0 && <strong>{rateLabel(value)}</strong>}
              </>
            )}
            {save.isError && (
              <p role="alert">
                {save.error instanceof ApiError && save.error.status === 409
                  ? label(
                      'Rate changed. Cancel and review the latest rate.',
                      'Tỷ giá đã thay đổi. Hãy hủy và kiểm tra lại.',
                    )
                  : errorMessage(save.error)}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => open(null)}>
                {label('Cancel', 'Hủy')}
              </Button>
              <Button type="submit" disabled={!allowed || duplicate || value.code === 'VND'}>
                {draft.removing ? remove : label('Save rate', 'Lưu tỷ giá')}
              </Button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  )
}
