import type { components } from '@/shared/contracts'
export { isRouteId } from '@/shared/returnPath'

type Schema = components['schemas']
export type Mode = NonNullable<Schema['SettlementMode']>
type Id = string | number
type Snapshot = Schema['SettlementSnapshot']

export function isMode(value: unknown): value is Mode {
  return value === 'Direct' || value === 'Simplified'
}

export function currentBreakdownPath(groupId: Id, mode: Mode, memberId: Id) {
  return `/g/${groupId}/breakdown/current/${mode}/${memberId}`
}

export function savedBreakdownPath(groupId: Id, memberId: Id) {
  return `/g/${groupId}/breakdown/latest/${memberId}`
}

export function snapshotIdentity(snapshot: Snapshot) {
  return { previewVersion: snapshot.preview.previewVersion, settledAt: snapshot.settledAt }
}

export function snapshotReplaced(snapshot: Snapshot, identity: unknown) {
  if (
    !identity ||
    typeof identity !== 'object' ||
    !('previewVersion' in identity) ||
    !('settledAt' in identity)
  )
    return false
  return (
    identity.previewVersion !== snapshot.preview.previewVersion ||
    identity.settledAt !== snapshot.settledAt
  )
}

const indexes = new WeakMap<Snapshot, ReturnType<typeof indexSnapshot>>()

function indexSnapshot(snapshot: Snapshot) {
  return {
    events: new Map(snapshot.events.map((event) => [String(event.id), event])),
    members: new Map(
      snapshot.explanations.map((explanation) => [
        String(explanation.member.id),
        {
          explanation,
          lines: new Map(explanation.events.map((line) => [String(line.eventId), line])),
        },
      ]),
    ),
  }
}

export function savedExplanation(snapshot: Snapshot, memberId: Id) {
  let index = indexes.get(snapshot)
  if (!index) {
    index = indexSnapshot(snapshot)
    indexes.set(snapshot, index)
  }
  const member = index.members.get(String(memberId))
  return member && { ...member, events: index.events }
}
