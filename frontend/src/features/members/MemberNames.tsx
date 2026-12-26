import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/shared/api'
import './members.css'

export const groupMemberLimit = 20

export const splitNames = (text: string) =>
  text
    .split(/[,\r\n]+/)
    .map((name) => name.trim())
    .filter(Boolean)

// Ignore case while preserving accents. PostgreSQL remains authoritative on submission.
const nameKey = (name: string) => name.trim().normalize('NFC').toLowerCase()
export function duplicateIndices(names: string[], existing: string[]) {
  const seen = new Set(existing.map(nameKey))
  const conflicts: number[] = []
  names.forEach((name, index) => {
    const key = nameKey(name)
    if (key && seen.has(key)) conflicts.push(index)
    seen.add(key)
  })
  return conflicts
}

export function useMemberNames(existing: string[], optional = false) {
  const [chips, setChips] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [required, setRequired] = useState(false)
  const [rejected, setRejected] = useState<number[]>([])
  const rootId = useId()
  const conflicts = [...duplicateIndices(chips, existing), ...rejected]
  const capacity = Math.max(0, groupMemberLimit - existing.length)
  const remaining = capacity - chips.filter((name) => name.trim()).length - splitNames(draft).length

  function update(next: string[], pending = '') {
    setChips(next)
    setDraft(pending)
    setRequired(false)
    setRejected([])
  }

  function focusConflict(index: number) {
    requestAnimationFrame(() =>
      document
        .getElementById(rootId)
        ?.querySelector<HTMLInputElement>(`[data-name-index="${index}"]`)
        ?.focus(),
    )
  }

  function commit(text = draft) {
    const names = [...chips.map((name) => name.trim()).filter(Boolean), ...splitNames(text)]
    update(names)
    return names
  }

  function validate() {
    const names = commit()
    if (!optional && !names.length) {
      setRequired(true)
      document.getElementById(rootId)?.querySelector<HTMLInputElement>('.gm-input')?.focus()
      return
    }
    const conflicts = duplicateIndices(names, existing)
    if (conflicts.length) {
      focusConflict(conflicts[0])
      return
    }
    if (names.length > capacity) return
    return names
  }

  function reject(error: unknown) {
    if (error instanceof ApiError && error.code === 'duplicate_member' && error.indices.length) {
      setRejected(error.indices)
      focusConflict(error.indices[0])
    }
  }
  return {
    rootId,
    chips,
    draft,
    conflicts,
    required,
    optional,
    capacity,
    remaining,
    update,
    commit,
    validate,
    reject,
  }
}

export function MemberNames({ editor }: { editor: ReturnType<typeof useMemberNames> }) {
  const { t } = useTranslation('groups')
  const id = useId()
  const { chips, conflicts, draft, update, commit, optional, required, capacity, remaining } =
    editor
  return (
    <div id={editor.rootId} className="gm-editor">
      <label htmlFor={id}>{t(optional ? 'optional' : 'names')}</label>
      <small id={id + '-hint'}>{t('hint')}</small>
      <p id={id + '-capacity'} aria-live="polite">
        {remaining < 0
          ? t('overCapacity', { count: -remaining })
          : t('places', { count: remaining })}
      </p>
      <div className="gm-chips">
        {chips.map((name, index) => (
          <div key={index} className="gm-chip" data-invalid={conflicts.includes(index)}>
            <input
              data-name-index={index}
              aria-label={t('chip', { number: index + 1 })}
              aria-invalid={conflicts.includes(index)}
              aria-describedby={conflicts.includes(index) ? id + '-error' : undefined}
              size={Math.max(3, name.length + 1)}
              value={name}
              onChange={(e) =>
                update(
                  chips.map((value, i) => (i === index ? e.target.value : value)),
                  draft,
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  document.getElementById(id)?.focus()
                }
              }}
            />
            <button
              type="button"
              aria-label={t('clear', { name })}
              onClick={() => {
                update(
                  chips.filter((_, i) => i !== index),
                  draft,
                )
                document.getElementById(id)?.focus()
              }}
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
      <input
        id={id}
        value={draft}
        autoComplete="off"
        className="gm-input"
        disabled={capacity === 0}
        aria-describedby={id + '-hint ' + id + '-capacity'}
        aria-invalid={required}
        onChange={(e) => update(chips, e.target.value)}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text')
          if (!/[,\r\n]/.test(text)) return
          e.preventDefault()
          const input = e.currentTarget
          commit(
            draft.slice(0, input.selectionStart ?? 0) +
              text +
              draft.slice(input.selectionEnd ?? draft.length),
          )
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ',') && !e.nativeEvent.isComposing) {
            e.preventDefault()
            commit()
          }
        }}
      />
      {Boolean(conflicts.length || required) && (
        <p id={id + '-error'} role="alert">
          {t(required ? 'required' : 'duplicate')}
        </p>
      )}
    </div>
  )
}
