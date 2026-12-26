import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigationType } from 'react-router'
import type { components } from '@/shared/contracts'
import i18n from '@/shared/i18n'
import { formatMoney } from '@/shared/ui'
import { rememberBreakdownOrigin } from '../breakdown/navigation'
import './paymentEvidence.css'

const en = {
  why: 'Why this payment?',
  cancellations: 'Which amounts cancel out?',
  unavailable: 'Detailed payment explanations are unavailable for this saved settlement.',
  owe: '{{from}} owes {{to}} {{amount}}.',
  oweOwn: 'You owe {{to}} {{amount}}.',
  owedToOwn: '{{from}} owes you {{amount}}.',
  pay: '{{from}} pays {{to}} {{amount}}.',
  payOwn: 'You pay {{to}} {{amount}}.',
  paidToOwn: '{{from}} pays you {{amount}}.',
  source: 'For <event>{{title}}</event>',
  repayment: 'Repayment adjustment',
  retained: 'Already owed to the same recipient',
  chain: 'This payment settles the amounts in this chain.',
  chainCovers: 'The {{amount}} payment to {{to}} covers the debt {{from}} owes {{to}}.',
  chainCoversOwn: 'The {{amount}} payment to {{to}} covers the debt you owe {{to}}.',
  exchange: 'For these amounts, the suggested payments switch recipients.',
  replaces: 'This {{amount}} portion replaces the payment {{from}} owed {{to}}.',
  replacesOwn: 'This {{amount}} portion replaces the payment you owed {{to}}.',
  paysInstead: '{{from}} pays {{to}} instead.',
  paysInsteadOwn: 'You pay {{to}} instead.',
  you: 'you',
  cancellation: 'These amounts cancel each other out.',
  originals: 'Original obligations',
  suggested: 'Suggested payments',
}
const vi: typeof en = {
  why: 'Vì sao có khoản thanh toán này?',
  cancellations: 'Những khoản nào bù trừ cho nhau?',
  unavailable: 'Bản quyết toán đã lưu này chưa có giải thích chi tiết cho từng khoản.',
  owe: '{{from}} nợ {{to}} {{amount}}.',
  oweOwn: 'Bạn nợ {{to}} {{amount}}.',
  owedToOwn: '{{from}} nợ bạn {{amount}}.',
  pay: '{{from}} trả {{to}} {{amount}}.',
  payOwn: 'Bạn trả {{to}} {{amount}}.',
  paidToOwn: '{{from}} trả bạn {{amount}}.',
  source: 'Cho sự kiện <event>{{title}}</event>',
  repayment: 'Điều chỉnh do đã trả nợ',
  retained: 'Khoản nợ đã thuộc về cùng người nhận',
  chain: 'Khoản thanh toán này bù đủ các khoản nợ trong chuỗi.',
  chainCovers: 'Khoản {{amount}} trả cho {{to}} bù cho số tiền mà {{from}} nợ {{to}}.',
  chainCoversOwn: 'Khoản {{amount}} trả cho {{to}} bù cho số tiền mà bạn nợ {{to}}.',
  exchange: 'Với các khoản này, những thanh toán được đề xuất đổi người nhận.',
  replaces: 'Phần {{amount}} này thay cho khoản tiền mà {{from}} nợ {{to}}.',
  replacesOwn: 'Phần {{amount}} này thay cho khoản tiền mà bạn nợ {{to}}.',
  paysInstead: '{{from}} sẽ trả khoản này cho {{to}}.',
  paysInsteadOwn: 'Bạn sẽ trả khoản này cho {{to}}.',
  you: 'bạn',
  cancellation: 'Các khoản này bù trừ cho nhau.',
  originals: 'Các khoản nợ ban đầu',
  suggested: 'Các khoản thanh toán đề xuất',
}
for (const [language, copy] of Object.entries({ en, vi }))
  i18n.addResourceBundle(language, 'paymentEvidence', copy)

type Id = string | number
type Evidence = components['schemas']['SettlementEvidence']
export type PaymentEvidenceSource = Pick<
  components['schemas']['SettlementSnapshot'],
  'evidence' | 'obligations'
>
type EventLink = (eventId: string, memberId: string) => { to: string; state: object } | undefined
export type PaymentEvidenceContext = {
  source: PaymentEvidenceSource
  currency: string
  viewer: Id
  members: { id: Id; name: string }[]
  events: { id: Id; title: string }[]
  eventLink: EventLink
}

const openDisclosures = new Map<string, Set<string>>()
const evidenceIndexes = new WeakMap<PaymentEvidenceSource, ReturnType<typeof indexEvidence>>()

function indexEvidence(source: PaymentEvidenceSource) {
  const transfers = new Map<string, Evidence[]>()
  const cancellations: Evidence[] = []
  for (const cycle of source.evidence ?? []) {
    if (cycle.kind === 'Cancellation') cancellations.push(cycle)
    for (const { transferId } of cycle.legs) {
      if (transferId == null) continue
      const key = String(transferId)
      const portions = transfers.get(key) ?? []
      portions.push(cycle)
      transfers.set(key, portions)
    }
  }
  const obligations = new Map(source.obligations?.map((row) => [String(row.id), row]))
  return { cancellations, transfers, obligations }
}

function groupPortions(
  portions: Evidence[],
  obligations: ReturnType<typeof indexEvidence>['obligations'],
) {
  const grouped = new Map<string, Evidence>()
  for (const portion of portions) {
    const key = JSON.stringify([
      portion.kind,
      portion.legs.map((leg) => {
        const obligation = obligations.get(String(leg.obligationId))
        return [
          leg.fromId,
          leg.toId,
          leg.transferId,
          obligation?.eventId,
          obligation?.repaymentId,
          obligation?.eventId == null ? leg.obligationId : null,
        ]
      }),
    ])
    const prior = grouped.get(key)
    grouped.set(
      key,
      prior ? { ...prior, amount: Number(prior.amount) + Number(portion.amount) } : portion,
    )
  }
  return [...grouped.values()]
}

export function PaymentEvidence({
  context,
  transferId,
  memberId,
}: {
  context: PaymentEvidenceContext
  transferId?: Id | null
  memberId?: Id
}) {
  const { t } = useTranslation(['paymentEvidence', 'settlements'])
  const { key } = useLocation()
  const navigation = useNavigationType()
  const disclosure = String(transferId ?? 'cancellations')
  const [open, setOpen] = useState(
    () => navigation === 'POP' && Boolean(openDisclosures.get(key)?.has(disclosure)),
  )
  const { source, currency, viewer, members, events, eventLink } = context
  if (!source.evidence?.length) return null
  let evidence = evidenceIndexes.get(source)
  if (!evidence) {
    evidence = indexEvidence(source)
    evidenceIndexes.set(source, evidence)
  }
  const { obligations, transfers, cancellations } = evidence
  const raw =
    transferId == null
      ? cancellations.filter(
          ({ legs }) =>
            memberId === undefined ||
            legs.some(
              ({ fromId, toId }) =>
                String(fromId) === String(memberId) || String(toId) === String(memberId),
            ),
        )
      : transfers.get(String(transferId))
  if (!raw?.length) return null

  const portions = open ? groupPortions(raw, obligations) : []
  const membersById = new Map(open ? members.map(({ id, name }) => [String(id), name]) : [])
  const eventsById = new Map(open ? events.map(({ id, title }) => [String(id), title]) : [])
  const name = (id: Id) => membersById.get(String(id)) ?? t('settlements:unknown', { id })
  const own = (id: Id) => String(id) === String(viewer)
  const objectName = (id: Id) => (own(id) ? t('you') : name(id))
  const personPhrase = (action: 'owe' | 'pay', from: Id, to: Id, amount: string) => {
    const owns = own(from)
    const receives = own(to)
    const message = owns
      ? (`${action}Own` as const)
      : receives
        ? action === 'owe'
          ? 'owedToOwn'
          : 'paidToOwn'
        : action
    return t(message, { from: name(from), to: name(to), amount })
  }
  return (
    <details
      className="payment-evidence"
      open={open}
      onToggle={(event) => {
        const opened = event.currentTarget.open
        setOpen(opened)
        const previous = openDisclosures.get(key)
        if (opened) {
          const disclosures = previous ?? new Set<string>()
          disclosures.add(disclosure)
          openDisclosures.set(key, disclosures)
          if (openDisclosures.size > 30) {
            const oldest = openDisclosures.keys().next().value
            if (oldest !== undefined) openDisclosures.delete(oldest)
          }
        } else {
          previous?.delete(disclosure)
          if (!previous?.size) openDisclosures.delete(key)
        }
      }}
    >
      <summary>{t(transferId == null ? 'cancellations' : 'why')}</summary>
      {open && (
        <ol className="payment-portions">
          {portions.map(({ id, kind, amount, legs }) => {
            const value = formatMoney(amount, currency)
            const original = legs.filter((leg) => leg.obligationId != null)
            const suggested = legs.filter((leg) => leg.transferId != null)
            // Evidence stores suggested transfers in reverse so they close each obligation cycle.
            // The reversed edge's destination is the person making the suggested payment.
            const payment = suggested.find((leg) => String(leg.transferId) === String(transferId))
            const originalRecipient = original.find(
              (leg) => String(leg.fromId) === String(payment?.toId),
            )
            const replacement = suggested.find(
              (leg) => String(leg.fromId) === String(originalRecipient?.toId),
            )
            const lastDebt = original.at(-1)
            const label =
              kind === 'Direct'
                ? 'retained'
                : kind === 'Chain'
                  ? 'chain'
                  : kind === 'Reassignment'
                    ? 'exchange'
                    : 'cancellation'
            let explanation = t(label)
            if (kind === 'Chain' && lastDebt) {
              explanation = t(own(lastDebt.fromId) ? 'chainCoversOwn' : 'chainCovers', {
                amount: value,
                from: name(lastDebt.fromId),
                to: objectName(lastDebt.toId),
              })
            }
            if (kind === 'Reassignment' && originalRecipient && replacement) {
              const to = objectName(originalRecipient.toId)
              explanation = [
                t(own(originalRecipient.fromId) ? 'replacesOwn' : 'replaces', {
                  amount: value,
                  from: name(originalRecipient.fromId),
                  to,
                }),
                t(own(replacement.toId) ? 'paysInsteadOwn' : 'paysInstead', {
                  from: name(replacement.toId),
                  to,
                }),
              ].join(' ')
            }
            return (
              <li key={id}>
                {portions.length > 1 && <strong>{value}</strong>}
                {kind === 'Direct' && portions.length > 1 && <p>{t(label)}</p>}
                <div className="payment-obligations">
                  {kind === 'Reassignment' && <strong>{t('originals')}</strong>}
                  {original.map(({ fromId, toId, obligationId }, index) => {
                    const obligation = obligations.get(String(obligationId))
                    const eventId = obligation?.eventId
                    const title = eventId == null ? undefined : eventsById.get(String(eventId))
                    const link =
                      eventId == null ? undefined : eventLink(String(eventId), String(fromId))
                    return (
                      <div key={index}>
                        {personPhrase('owe', fromId, toId, value)}
                        {title && (
                          <small>
                            <Trans
                              t={t}
                              i18nKey="source"
                              values={{ title }}
                              components={{
                                event: link ? (
                                  <Link
                                    {...link}
                                    onClick={(event) => rememberBreakdownOrigin(event, key)}
                                  />
                                ) : (
                                  <span />
                                ),
                              }}
                            />
                          </small>
                        )}
                        {obligation?.repaymentId != null && <small>{t('repayment')}</small>}
                      </div>
                    )
                  })}
                </div>
                {kind !== 'Direct' && <p>{explanation}</p>}
                {kind !== 'Direct' && suggested.length > 0 && (
                  <div className="payment-obligations">
                    {kind === 'Reassignment' && <strong>{t('suggested')}</strong>}
                    {suggested.map(({ fromId, toId, transferId }) => (
                      <div key={transferId}>{personPhrase('pay', toId, fromId, value)}</div>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </details>
  )
}
