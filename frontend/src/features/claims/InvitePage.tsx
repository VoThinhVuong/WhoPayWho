import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { QRCodeSVG } from 'qrcode.react'
import { call, message } from './claimApi'
import './claims.css'

type Member = { id: number; name: string; active: boolean }
type Invitation = { member: Member; url: string; expiresAt: string }

export default function InvitePage() {
  const { groupId } = useParams()
  if (!groupId || !/^[1-9][0-9]*$/.test(groupId))
    return <Link to="/">Invalid group. Return to your account.</Link>
  return <CreatorInvites key={groupId} path={'/groups/' + groupId} />
}

function CreatorInvites({ path }: { path: string }) {
  const [group, setGroup] = useState<{ name: string }>()
  const [members, setMembers] = useState<Member[]>()
  const [invitation, setInvitation] = useState<Invitation>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([call<{ name: string }>(path), call<Member[]>(path + '/claims')])
      .then(([group, list]) => {
        if (active) {
          setGroup(group)
          setMembers(list)
        }
      })
      .catch((err) => {
        if (active) setError(message(err))
      })
    return () => {
      active = false
    }
  }, [path])

  async function changeLink(member: Member, revoke: boolean) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const endpoint = path + '/claims/' + member.id
      if (revoke) {
        await call(endpoint, 'DELETE')
        if (invitation?.member.id === member.id) setInvitation(undefined)
        setNotice('Invitation revoked for ' + member.name + '.')
      } else {
        const { token, expiresAt } = await call<{ token: string; expiresAt: string }>(
          endpoint,
          'POST',
        )
        setInvitation({
          member,
          expiresAt,
          url: location.origin + '/claim#t=' + encodeURIComponent(token),
        })
      }
      setMembers((list) => list?.map((m) => (m.id === member.id ? { ...m, active: !revoke } : m)))
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!invitation) return
    try {
      await navigator.clipboard.writeText(invitation.url)
      setNotice('Private link copied.')
    } catch {
      setNotice('Select the private link below and copy it manually.')
    }
  }

  return (
    <main className="wp-screen claim-page">
      <article>
        <span className="invite-label">Private invitations</span>
        <h1>{group?.name ?? 'Invite a member'}</h1>
        {!members && !error && <p role="status">Loading spots…</p>}
        {members?.length === 0 && (
          <p>All spots have been claimed. Add a guest to invite someone new.</p>
        )}
        {!!members?.length && (
          <p>
            Share privately. Anyone with the link can claim that spot and access the whole group.
            Replacing a link disables its previous QR and copies.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {invitation && (
          <section className="invite-qr">
            <h2>For {invitation.member.name}</h2>
            <QRCodeSVG
              value={invitation.url}
              title={'Private invitation for ' + invitation.member.name}
              marginSize={4}
              size={224}
              level="M"
            />
            <small>
              Expires {new Date(invitation.expiresAt).toLocaleString()}. Copy before closing. This
              code is shown only once.
            </small>
            <input
              aria-label="Private link"
              value={invitation.url}
              onFocus={(e) => e.target.select()}
              readOnly
            />
            <button onClick={copy}>Copy link</button>
            <button
              className="quiet"
              onClick={() => {
                setInvitation(undefined)
                setNotice('')
              }}
            >
              Hide code
            </button>
          </section>
        )}
        {members?.map((member) => (
          <div className="invite-row" key={member.id}>
            <strong>{member.name}</strong>
            <button disabled={busy} onClick={() => changeLink(member, false)}>
              {member.active ? 'Replace link' : 'Invite'}
            </button>
            {member.active && (
              <button className="quiet" disabled={busy} onClick={() => changeLink(member, true)}>
                Revoke
              </button>
            )}
          </div>
        ))}
        <Link to="/">Back to account</Link>
      </article>
    </main>
  )
}
