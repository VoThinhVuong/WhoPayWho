import { Link } from 'react-router'
import {
  ArrowLeft,
  ArrowRight,
  Car,
  ChevronRight,
  Coffee,
  Plus,
  Utensils,
  Waves,
} from 'lucide-react'

// These fixtures intentionally have no dependency on the user's session or the API.
const events = [
  { name: 'Seafood dinner', by: 'You', amount: 900000, icon: Utensils },
  { name: 'Airport taxi', by: 'Lan', amount: 180000, icon: Car },
  { name: 'Coffee by the beach', by: 'An', amount: 120000, icon: Coffee },
]
const transfers = [
  { by: 'Lan', amount: 220000 },
  { by: 'An', amount: 280000 },
]
const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const amount = (value: number) => vnd.format(value)
const previous: Record<string, string> = {
  groups: 'login',
  detail: 'groups',
  add: 'detail',
  settle: 'detail',
  breakdown: 'detail',
}
const titles: Record<string, string> = {
  groups: 'My groups',
  detail: 'Đà Nẵng weekend',
  add: 'Add event',
  settle: 'Settle up',
  breakdown: 'Your balance',
}

function Overview({ groups }: { groups: boolean }) {
  return (
    <>
      <article className="wp-total">
        <div>
          <p>You’re owed</p>
          <strong>{amount(500000)}</strong>
          <Link to="?screen=breakdown">
            See breakdown <ArrowRight size={16} />
          </Link>
        </div>
        <div className="wp-faces" aria-label="Minh, Lan and An">
          {['M', 'L', 'A'].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      </article>
      {groups ? (
        <>
          <h2>Active groups</h2>
          <Link className="wp-row" to="?screen=detail">
            <span className="wp-symbol">
              <Waves />
            </span>
            <div>
              Đà Nẵng weekend<small>3 members · 3 events</small>
            </div>
            <ChevronRight size={20} />
          </Link>
        </>
      ) : (
        <>
          <div className="wp-choices">
            <Link className="wp-action" to="?screen=add">
              <Plus size={18} /> Add event
            </Link>
            <Link className="wp-action" to="?screen=settle">
              Settle up <ArrowRight size={18} />
            </Link>
          </div>
          <h2>Recent events</h2>
          {events.map(({ icon: Icon, by, name, amount: value }) => (
            <div className="wp-row" key={name}>
              <span className="wp-symbol">
                <Icon size={21} />
              </span>
              <div>
                {name}
                <small>{by} paid</small>
              </div>
              <strong>{amount(value)}</strong>
            </div>
          ))}
        </>
      )}
    </>
  )
}

function sampleBalances() {
  let running = 0
  return events.map(({ by, name, amount: value }) => {
    const paid = by === 'You' ? value : 0
    const share = value / 3
    const net = paid - share
    running += net
    return { name, paid, share, net, running }
  })
}

const balances = sampleBalances()

function Breakdown() {
  return (
    <>
      <p>
        Equal split between you, Lan and An. Each event changes your balance by what you paid minus
        your share.
      </p>
      {balances.map(({ name, paid, share, net, running }) => {
        return (
          <article className="wp-lines" key={name}>
            <h2>{name}</h2>
            <p>
              You paid <span>{amount(paid)}</span>
            </p>
            <p>
              Your share <span>{amount(share)}</span>
            </p>
            <p>
              Change{' '}
              <b>
                {net > 0 ? '+' : ''}
                {amount(net)}
              </b>
            </p>
            <p>
              Balance <b>{amount(running)}</b>
            </p>
          </article>
        )
      })}
      <Link className="wp-action" to="?screen=settle">
        See transfers <ArrowRight size={18} />
      </Link>
    </>
  )
}

function AddEvent() {
  return (
    <>
      <p>Sample draft · Read-only preview</p>
      <article className="wp-lines">
        <p>
          Event <b>Bike rental</b>
        </p>
        <p>
          Amount <b>{amount(150000)}</b>
        </p>
        <p>
          Paid by <b>You</b>
        </p>
        <p>
          Split <b>Equally</b>
        </p>
      </article>
      <h2>Individual shares</h2>
      {['You', 'Lan', 'An'].map((person) => (
        <div className="wp-row" key={person}>
          <div>{person}</div>
          <strong>{amount(50000)}</strong>
        </div>
      ))}
      <Link className="wp-action" to="?screen=detail">
        Back to group
      </Link>
    </>
  )
}

export default function SampleScreens({ screen }: { screen: string }) {
  return (
    <section className="wp-sample">
      <Link to={'?screen=' + previous[screen]}>
        <ArrowLeft size={17} /> {screen === 'groups' ? 'Login' : titles[previous[screen]]}
      </Link>
      <h1>{titles[screen]}</h1>
      {(screen === 'groups' || screen === 'detail') && <Overview groups={screen === 'groups'} />}
      {screen === 'add' && <AddEvent />}
      {screen === 'breakdown' && <Breakdown />}
      {screen === 'settle' && (
        <>
          <p>Two suggested transfers settle your group. No money moves in this preview.</p>
          {transfers.map(({ by, amount: value }) => (
            <div className="wp-row" key={by}>
              <span className="wp-symbol">{by[0]}</span>
              <div>{by} pays you</div>
              <strong>{amount(value)}</strong>
            </div>
          ))}
          <Link className="wp-action" to="?screen=breakdown">
            See breakdown <ArrowRight size={18} />
          </Link>
        </>
      )}
    </section>
  )
}
