import type { components } from './contracts'
export type Rate = components['schemas']['ExchangeRate']
export type MoneyUnit = string | Rate
export const placesFor = (currency: MoneyUnit) =>
  typeof currency === 'string' ? (currency === 'VND' ? 0 : 2) : Number(currency.decimalPlaces)
export function formatForeign(amount: number | string, rate: Rate) {
  const places = placesFor(rate)
  return (
    Number(amount).toLocaleString('en-US', {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    }) +
    ' ' +
    rate.code
  )
}
export function rateLabel(rate: Rate) {
  return (
    Number(rate.quantity).toLocaleString('en-US') +
    ' ' +
    rate.code +
    ' = ' +
    Number(rate.vndRate).toLocaleString('vi-VN', { maximumFractionDigits: 8 }) +
    ' ₫'
  )
}

// Match the server's integer ratio, including half-dong ties.
export function vndAmount(minor: number, rate: Rate) {
  const units = BigInt(rate.quantity) * 10n ** BigInt(placesFor(rate) + 8)
  const scaled = BigInt(Number(rate.vndRate).toFixed(8).replace('.', ''))
  const rounded = (BigInt(Math.abs(minor)) * scaled + units / 2n) / units
  return minor < 0 ? -rounded : rounded
}
