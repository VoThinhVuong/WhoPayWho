import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { currentAccount } from '../auth/authApi'
import { call, message } from './claimApi'
import { createGroup, groups as listGroups } from '../../shared/api'
import type { components } from '../../shared/contracts'
import './claims.css'

type Group = components['schemas']['GroupResponse']

export default function MyGroups() {
  const navigate = useNavigate()
  const [groups, setGroups] = useState<Group[]>()
  const [guest, setGuest] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const account = await currentAccount(controller.signal)
      if (!account) throw new Error('Sign in to see your groups.')
      const list = await listGroups()
      if (!controller.signal.aborted) {
        setGuest(account.kind === 'Guest')
        setGroups(list)
      }
    }
    load().catch((err) => {
      if (!controller.signal.aborted) setError(message(err))
    })
    return () => controller.abort()
  }, [])

  async function create(form: HTMLFormElement, group?: Group) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const body = { name: String(new FormData(form).get('name')).trim() }
      if (group) {
        await call('/groups/' + group.id + '/members', 'POST', body)
        navigate('/invites/' + group.id)
      } else {
        const created = await createGroup(body)
        setGroups((list) => [...(list ?? []), created])
        form.reset()
      }
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="wp-screen claim-page">
      <article>
        <Link to="/">Back to account</Link>
        <h1>My groups</h1>
        {guest && (
          <p>
            Only you can invite people to groups you create. Secure your guest account before you
            lose access to this browser.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {!groups && !error && <p>Loading groups...</p>}
        {groups && (
          <form
            className="wpw-options"
            onSubmit={(e) => {
              e.preventDefault()
              void create(e.currentTarget)
            }}
          >
            <label>
              Group name
              <input required name="name" placeholder="Weekend trip" />
            </label>
            <button disabled={busy}>Create group</button>
          </form>
        )}
        {groups?.map((group) => (
          <section key={group.id}>
            <h2>{group.name}</h2>
            {group.isCreator ? (
              <>
                <Link to={'/invites/' + group.id}>Manage invitations</Link>
                <form
                  className="wpw-options"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void create(e.currentTarget, group)
                  }}
                >
                  <label>
                    Guest name
                    <input required name="name" placeholder="Add a spot for a friend" />
                  </label>
                  <button disabled={busy}>Add guest</button>
                </form>
              </>
            ) : (
              <p>Member</p>
            )}
          </section>
        ))}
      </article>
    </main>
  )
}
