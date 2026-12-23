import {
  CornerDownLeft,
  Store,
  ArrowDownLeft,
  LockKeyhole,
  ArrowUpRight,
} from 'lucide-react'
import { txLink, type Run } from './network'

export function Flow({ run }: { run: Run }) {
  const [order] = run.orders
  const extra = order.received - order.settled
  const done = !!run.refund
  const total = run.orders.reduce((n, o) => n + o.received, 0)
  const paid = run.orders.reduce((n, o) => n + o.settled, 0)
  const Icon = done ? CornerDownLeft : LockKeyhole
  return (
    <section className="flow" aria-label="Fund flow">
      <div className="flowHeader">
        <span>
          <span className="pulsemark">◆</span> Fund flow
        </span>
        <a target="_blank" rel="noreferrer" href={txLink(run.payment.hash)}>
          Ledger #{run.payment.ledger.toLocaleString('en-US')}{' '}
          <ArrowUpRight size={14} />
        </a>
      </div>
      <div className="graphic">
        <div className="inflow">
          <label>
            <ArrowDownLeft size={17} /> Received
          </label>
          <strong>
            {total}.00 <i>XLM</i>
          </strong>
          <small>4 transfers · 3 tickets</small>
        </div>
        <div className="threads">
          <svg
            className="ribbons"
            viewBox="0 0 600 170"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="sale">
                <stop stopColor="#6db9a6" stopOpacity=".12" />
                <stop offset=".43" stopColor="#a6ffb6" />
                <stop offset=".6" stopColor="#b5ff90" />
                <stop offset="1" stopColor="#afff68" stopOpacity=".78" />
              </linearGradient>
              <linearGradient id="payback">
                <stop stopColor="#65ecbb" />
                <stop offset="1" stopColor={done ? '#63dcea' : '#ffca74'} />
              </linearGradient>
            </defs>
            {Array.from({ length: 38 }, (_, i) => {
              const a = i - 18.5
              return (
                <path
                  key={i}
                  d={`M0 ${85 + a * 0.8} C92 ${85 + a * 0.8} 134 ${86 + a * 3.9} 222 ${85 + a * 1.5} S322 ${70 + a * 1.2} 400 ${53 + a * 1.2} S526 ${35 + a * 0.55} 600 ${35 + a * 0.55}`}
                  stroke="url(#sale)"
                  fill="none"
                  strokeWidth={i % 5 === 0 ? 1.5 : 0.8}
                  opacity={0.52 + 0.32 * Math.cos(i)}
                />
              )
            })}
            {Array.from({ length: 19 }, (_, i) => (
              <path
                key={i}
                d={`M300 85 C413 ${85 + (i - 9) * 0.4} 407 ${135 + (i - 9) * 3.6} 526 ${135 + (i - 9) * 0.9} L600 ${135 + (i - 9) * 0.9}`}
                fill="none"
                strokeWidth="1"
                opacity=".53"
                stroke="url(#payback)"
              />
            ))}
            <path d="M0 85 H300 C375 85 422 35 600 35" className="spark" />
            <path
              d="M300 85 C413 85 407 135 526 135 H600"
              className="spark slow"
            />
          </svg>
          <div className="coin">
            <svg
              viewBox="0 0 64 64"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
            >
              <path d="M9 38 55 15M9 49 55 26M14 35A19 19 0 0 1 47 19M50 29A19 19 0 0 1 17 45" />
            </svg>
          </div>
        </div>
        <div className="outflow">
          <div>
            <label>
              <Store size={15} /> Merchant
            </label>
            <b>
              {paid}.00 <i>XLM</i>
            </b>
          </div>
          <div className={done ? 'back' : 'held'}>
            <label>
              <Icon size={15} />
              {done ? 'Returned to buyer' : 'Awaiting refund'}
            </label>
            <b>
              {extra}.00 <i>XLM</i>
            </b>
          </div>
        </div>
      </div>
    </section>
  )
}
