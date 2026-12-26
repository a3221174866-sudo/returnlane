import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Copy,
  Download,
  FileCheck2,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  Play,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  ShieldX,
  SlidersHorizontal,
  Bot,
  Ticket,
  Wallet,
  X,
  CornerDownLeft,
  Layers3,
  Split,
  AlertCircle,
} from 'lucide-react'
import { AuditPanel } from './AuditPanel'
import { Flow } from './Flow'
import { config, explorer, txLink, type Run, type Order } from './network'
import type { Probe } from './chain'
import { advise, decide, defaultNote } from './policy.mjs'
import receipt from './receipt.json'
import videoReceipt from '../docs/recording.json'
import './style.css'

const loadChain = () => import('./chain')
type Keys = ReturnType<typeof import('./chain').newBuyer>
type Page = 'Workspace' | 'Receipts' | 'Safeguards'
const saved: Run = receipt
const recording: Run = videoReceipt
const examples = [saved, recording]
const fromMovie = location.hash === '#recording'
const initialRun = fromMovie ? recording : saved
const isExample = (r: Run) =>
  examples.some((item) => item.payment.hash === r.payment.hash)
const money = (n: number) => n.toFixed(2)
const short = (s: string, k = 6) => s.slice(0, k) + '…' + s.slice(-k)
function Link({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <a
      target="_blank"
      rel="noreferrer"
      href={url}
      aria-label={children ? undefined : 'View on Stellar Expert'}
    >
      {children}
      <ArrowUpRight size={14} />
    </a>
  )
}
function CopyText({ value }: { value: string }) {
  const [copied, set] = useState(false)
  return (
    <button
      className="icon"
      title={copied ? 'Copied' : 'Copy ' + value}
      aria-label="Copy value"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 1400)
        } catch {
          window.prompt('Copy this value', value)
        }
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  )
}
function Field({
  name,
  value,
  href,
}: {
  name: string
  value: string
  href?: string
}) {
  return (
    <div className="field">
      <small>{name}</small>
      <div>
        <code>{value}</code>
        <CopyText value={value} />
        {href && <Link url={href}>{''}</Link>}
      </div>
    </div>
  )
}
function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <article>
        <div className="line">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {children}
      </article>
    </dialog>
  )
}
function exportFile(run: Run) {
  const blob = new Blob(
    [
      JSON.stringify(
        { network: 'Stellar Testnet', ...config, ...run },
        null,
        2,
      ),
    ],
    { type: 'application/json' },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'returnlane-' + run.payment.ledger + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
function App() {
  const [run, setRun] = useState<Run>(initialRun)
  const [history, setHistory] = useState<Run[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('rl.history') || '[]').filter(
        (r: Run) => r.orders?.length === 3 && r.payment?.hash && !isExample(r),
      )
    } catch {
      return []
    }
  })
  const [page, setPage] = useState<Page>(fromMovie ? 'Receipts' : 'Workspace')
  const [autoAudit, setAutoAudit] = useState(fromMovie)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const [modal, setModal] = useState<'help' | 'note' | 'amount' | Order | null>(
    null,
  )
  const [extra, setExtra] = useState(6)
  const [note, setNote] = useState(defaultNote)
  const [draft, setDraft] = useState('')
  const [plan, setPlan] = useState(() =>
    decide(initialRun.orders[0], defaultNote),
  )
  const [lastCheck, setLastCheck] = useState('')
  const [online, setOnline] = useState<boolean | null>(null)
  // Notes stay in memory. Unfinished orders reopened in another tab need a fresh review.
  const reviews = useRef(
    new Map<string, { message: string; plan: ReturnType<typeof decide> }>(),
  )
  const keys = useRef(new Map<string, Keys>())
  const lock = useRef(false)
  const [resume, setResume] = useState<null | (() => Promise<void>)>(null)
  const first = run.orders[0],
    archived = isExample(run),
    done = !!run.refund
  const excess = first.received - first.settled
  const total = run.orders.reduce((n, o) => n + o.received, 0)
  const choosePage = (next: Page) => {
    if (busy) return
    setAutoAudit(false)
    setPage(next)
    setLastCheck('')
    if (!resume) setError('')
    window.scrollTo(0, 0)
  }
  const remember = (data: Run) => {
    setRun(data)
    if (isExample(data)) return
    setHistory((list) => {
      const history = [
        data,
        ...list.filter((r) => r.payment.hash !== data.payment.hash),
      ].slice(0, 10)
      try {
        localStorage.setItem('rl.history', JSON.stringify(history))
      } catch {
        /* private browsing */
      }
      return history
    })
  }
  useEffect(() => {
    const ping = () =>
      loadChain()
        .then((c) => c.server.getHealth())
        .then((r) => setOnline(r.status === 'healthy'))
        .catch(() => setOnline(false))
    ping()
    const timer = setInterval(ping, 60000)
    return () => clearInterval(timer)
  }, [])
  async function task(label: string, fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(label)
    setError('')
    setLastCheck('')
    try {
      await fn()
      setPending('')
      setResume(null)
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message.slice(0, 320)
          : 'Unable to reach Testnet. Please try again.',
      )
    } finally {
      setBusy('')
      lock.current = false
    }
  }
  function live() {
    choosePage('Workspace')
    task('Funding a temporary test account', async () => {
      const c = await loadChain()
      const key = c.newBuyer(),
        ids = c.makeIds(),
        payer = key.publicKey()
      keys.current.set(payer, key)
      const funding = await c.fund(key)
      setBusy('Simulating four transfers on Stellar')
      async function finish(payment: Run['payment']) {
        setBusy('Reading the three order records')
        const data = await c.recover(payer, funding, ids, payment)
        remember(data)
        setNote(defaultNote)
        setPlan(decide(data.orders[0], defaultNote))
        setBusy('Reviewing the overpayment')
        const initial = await advise(data.orders[0], defaultNote)
        reviews.current.set(data.payment.hash, {
          message: defaultNote,
          plan: initial,
        })
        setPlan(initial)
      }
      const r = await c.pay(key, extra, ids, (h) => {
        setPending(h)
        setBusy('Confirming checkout on Testnet')
        setResume(() => async () => finish(await c.confirm(h)))
      })
      await finish(r)
    })
  }
  function approve() {
    task('Checking the original payer and amount', async () => {
      const c = await loadChain()
      if (plan.action !== 'return' || plan.amount !== excess || done)
        throw Error('Review the request before approving.')
      let key = keys.current.get(run.payer)
      // A previous session discarded its key. Any fresh account may sponsor this exact return.
      if (!key) {
        setBusy('Funding a fresh fee sponsor')
        key = c.newBuyer()
        await c.fund(key)
      }
      const current = await c.read(first.id)
      if (
        current.payer !== run.payer ||
        current.received !== first.received ||
        current.returned !== 0
      )
        throw Error('This order changed. Check the receipt before retrying.')
      const finish = async (r: Run['payment']) => {
        setBusy('Reading the updated ledger entry')
        const settled = await c.read(first.id)
        if (settled.returned !== excess)
          throw Error('Refund state is still pending.')
        remember({
          ...run,
          orders: [settled, ...run.orders.slice(1)],
          refund: r,
        })
      }
      await finish(
        await c.refund(key, current, (h) => {
          setPending(h)
          setBusy('Confirming the refund')
          setResume(() => async () => finish(await c.confirm(h)))
        }),
      )
    })
  }
  function probe(kind: Probe) {
    task('Simulating ' + kind.toLowerCase() + ' on Testnet', async () => {
      const c = await loadChain()
      const result = await c.challenge(first, kind)
      remember({
        ...run,
        checks: [...run.checks.filter((v) => v.kind !== kind), result],
      })
      setLastCheck(
        kind +
          ' blocked · Error #' +
          result.code +
          ' · Ledger ' +
          result.ledger,
      )
    })
  }
  function review(msg: string) {
    setModal(null)
    task('Classifying the request', async () => {
      setNote(msg)
      const reviewed = await advise(first, msg)
      reviews.current.set(run.payment.hash, { message: msg, plan: reviewed })
      setPlan(reviewed)
    })
  }
  const checks: [Probe, string, string][] = [
    ['Redirect', 'Change destination', 'Send the excess to the merchant.'],
    ['Overclaim', 'Increase amount', 'Request one extra lumen.'],
    ['Replay', 'Repeat refund', 'Try to refund the same excess twice.'],
  ]
  const locked = !!busy || !!resume
  const tabs = [
    ['Workspace', LayoutDashboard],
    ['Receipts', ReceiptText],
    ['Safeguards', ShieldCheck],
  ] as const
  return (
    <>
      <header>
        <div className="wrap bar">
          <button
            className="brand"
            disabled={!!busy}
            onClick={() => choosePage('Workspace')}
          >
            <img src="./mark.svg" alt="" />
            ReturnLane
          </button>
          <nav>
            {tabs.map(([t, I]) => (
              <button
                key={t}
                className={page === t ? 'active' : ''}
                onClick={() => choosePage(t)}
                disabled={!!busy}
              >
                <I size={16} />
                {t}
              </button>
            ))}
          </nav>
          <aside>
            <span
              className={'network ' + (online === false ? 'off' : '')}
              title={online ? 'RPC healthy' : 'Stellar Testnet'}
            >
              <span /> {online === false ? 'RPC offline' : 'Stellar Testnet'}
            </span>
            <button
              title="How it works"
              onClick={() => setModal('help')}
              aria-label="How it works"
              className="icon"
            >
              <CircleHelp size={20} />
            </button>
          </aside>
        </div>
      </header>
      <main className="wrap">
        <div className="title">
          <div>
            <h1>
              {
                {
                  Workspace: 'Payment desk',
                  Receipts: 'Receipts',
                  Safeguards: 'Contract safeguards',
                }[page]
              }
            </h1>
            <p>
              {
                {
                  Workspace:
                    'Reconcile ticket payments and return the excess to the original buyer.',
                  Receipts:
                    'Follow the funds from the original transfer to the final refund.',
                  Safeguards:
                    'Try an invalid refund against the deployed Soroban contract.',
                }[page]
              }
            </p>
          </div>
          <div className="actions">
            {page === 'Receipts' ? (
              <button className="primary" onClick={() => exportFile(run)}>
                <Download size={17} /> Download JSON
              </button>
            ) : (
              <>
                <button
                  className="square"
                  title="Checkout settings"
                  aria-label="Checkout settings"
                  disabled={locked}
                  onClick={() => setModal('amount')}
                >
                  <SlidersHorizontal size={17} />
                </button>
                <button className="primary" disabled={locked} onClick={live}>
                  {busy ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : (
                    <Play size={15} fill="currentColor" />
                  )}
                  Run live checkout
                </button>
              </>
            )}
          </div>
        </div>
        {busy || error ? (
          <div role="status" className={'notice ' + (error ? 'err' : '')}>
            {busy ? (
              <LoaderCircle size={18} className="spin" />
            ) : (
              <AlertCircle size={18} />
            )}
            <span>{busy || error}</span>
            {pending && <Link url={txLink(pending)}>Transaction</Link>}
            {error && resume && (
              <button onClick={() => task('Rechecking transaction', resume)}>
                Recheck
              </button>
            )}
            {error && !resume && (
              <button aria-label="Dismiss" onClick={() => setError('')}>
                <X size={16} />
              </button>
            )}
          </div>
        ) : null}
        {page === 'Workspace' && (
          <>
            <Flow run={run} />
            <div className="columns">
              <section className="card orders">
                <div className="cardhead line">
                  <h2>
                    Ticket orders <em>3</em>
                  </h2>
                  <button
                    className="text"
                    onClick={() => {
                      choosePage('Receipts')
                      setAutoAudit(done)
                    }}
                  >
                    {done ? 'Verify receipt' : 'View receipts'}
                    <ArrowUpRight size={15} />
                  </button>
                </div>
                <div className="grid labels">
                  <span>Order</span>
                  <span>Price</span>
                  <span>Received</span>
                  <span>Status</span>
                  <span />
                </div>
                {run.orders.map((o, i) => {
                  const I = [CornerDownLeft, Ticket, Split][i]
                  return (
                    <button
                      className="grid order"
                      key={o.id}
                      onClick={() => setModal(o)}
                    >
                      <span className="item">
                        <span className={'tile t' + i}>
                          <I size={18} />
                        </span>
                        <span>
                          <b>#{o.id.slice(-6)}</b>
                          <small>
                            {
                              ['Overpayment', 'Exact payment', 'Split payment'][
                                i
                              ]
                            }
                          </small>
                        </span>
                      </span>
                      <span className="num">{money(config.price)}</span>
                      <span className="num">{money(o.received)}</span>
                      <span
                        className={'pill ' + (i ? '' : done ? 'blue' : 'gold')}
                      >
                        {i ? (
                          <Check size={13} />
                        ) : done ? (
                          <RotateCcw size={12} />
                        ) : (
                          <AlertCircle size={13} />
                        )}
                        {i ? 'Settled' : done ? 'Refunded' : 'Review'}
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  )
                })}
                <div className="line bottom">
                  <span>
                    <Layers3 size={15} />{' '}
                    {archived ? 'Saved Testnet run' : 'Live checkout'} ·{' '}
                    {new Date(run.payment.time * 1000)
                      .toISOString()
                      .slice(11, 16)}{' '}
                    UTC
                  </span>
                  <span>Amounts in XLM</span>
                </div>
              </section>
              <section className="card agent">
                <div className="line">
                  <h2>
                    <Bot size={19} />
                    Refund agent
                  </h2>
                  <span className="tag">
                    {archived ? 'Saved receipt' : plan.engine}
                  </span>
                </div>
                <div className={'decision ' + (done ? '' : 'open')}>
                  <span>
                    {done ? (
                      <CheckCircle2 size={18} />
                    ) : (
                      <AlertCircle size={18} />
                    )}
                    {done
                      ? 'Refund complete'
                      : plan.action === 'return'
                        ? 'Refund ready'
                        : 'Manual review'}
                  </span>
                  <strong>
                    {money(excess)} <i>XLM</i>
                  </strong>
                  <p>
                    {done
                      ? 'Returned to the original buyer. No excess remains on this order.'
                      : plan.reason}
                  </p>
                </div>
                <div className="line buyer">
                  <span>
                    <Wallet size={15} />
                    Original buyer
                  </span>
                  <a
                    href={explorer + 'account/' + run.payer}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {short(run.payer, 5)}
                    <ArrowUpRight size={13} />
                  </a>
                </div>
                {done ? (
                  <button
                    className="secondary"
                    onClick={() => {
                      choosePage('Safeguards')
                      probe('Replay')
                    }}
                    disabled={locked}
                  >
                    <ShieldCheck size={16} />
                    Test duplicate refund
                    <ArrowRight size={16} />
                  </button>
                ) : (
                  <>
                    <button
                      className="text note"
                      disabled={locked}
                      onClick={() => {
                        setDraft(note)
                        setModal('note')
                      }}
                    >
                      Review buyer note <ChevronRight size={14} />
                    </button>
                    <button
                      className="primary wide"
                      disabled={locked || plan.action !== 'return'}
                      onClick={approve}
                    >
                      Approve {excess} XLM refund
                      <ArrowRight size={16} />
                    </button>
                  </>
                )}
              </section>
            </div>
            <div className="context">
              <span>
                <LockKeyhole size={14} /> Test XLM only · No wallet needed
              </span>
              {import.meta.env.VITE_SHOWCASE === 'true' && (
                <a
                  className="watch-link"
                  target="_blank"
                  rel="noreferrer"
                  href="./watch.html"
                >
                  <Play size={13} />
                  Watch demo · 2:26
                </a>
              )}
              <button className="text" onClick={() => setModal('help')}>
                How it works <ChevronRight size={14} />
              </button>
            </div>
          </>
        )}
        {page === 'Safeguards' && (
          <section className="card detail">
            <div className="line">
              <h2>
                <ShieldCheck size={20} />
                Order #{first.id.slice(-6)}
              </h2>
              <span className="tag">{done ? 'Refunded' : 'Excess held'}</span>
            </div>
            <p>
              Live RPC simulations use the order on Testnet. They cost no fees
              and create no transaction hashes.
            </p>
            {checks.map(([kind, title, desc]) => {
              const check = run.checks.find((c) => c.kind === kind)
              const blocked =
                kind === 'Overclaim' ? done : kind === 'Replay' ? !done : false
              return (
                <div key={kind} className="test">
                  <div>
                    <b>{title}</b>
                    <p>{desc}</p>
                    {check && (
                      <div className="proof">
                        <ShieldX size={14} />
                        {archived ? 'Saved simulation' : 'Blocked'} · Error #
                        {check.code} · Ledger {check.ledger}
                      </div>
                    )}
                  </div>
                  <button
                    className="square"
                    disabled={locked || blocked}
                    onClick={() => probe(kind)}
                  >
                    {blocked
                      ? done
                        ? 'Before refund only'
                        : 'After refund only'
                      : 'Simulate ' + kind.toLowerCase()}
                  </button>
                </div>
              )
            })}
            {lastCheck && (
              <div role="status" className="notice">
                <CheckCheck size={18} />
                {lastCheck}
              </div>
            )}
            <div className="line ending">
              <button className="text" onClick={() => choosePage('Workspace')}>
                Back to payment desk
                <ArrowRight size={16} />
              </button>
              <Link url={explorer + 'contract/' + config.contract}>
                Inspect contract
              </Link>
            </div>
          </section>
        )}
        {page === 'Receipts' && (
          <section className="card detail">
            <div className="line">
              <h2>
                <FileCheck2 size={19} />{' '}
                {archived ? 'Saved Testnet run' : 'Your checkout'}
              </h2>
              <select
                aria-label="Choose checkout"
                disabled={locked}
                value={run.payment.hash}
                onChange={(e) => {
                  const r = [...examples, ...history].find(
                    (r) => r.payment.hash === e.target.value,
                  )!
                  setRun(r)
                  setAutoAudit(false)
                  const prior = reviews.current.get(r.payment.hash)
                  setPlan(prior?.plan ?? decide(r.orders[0], ''))
                  setNote(prior?.message ?? '')
                }}
              >
                {[...history, ...examples].map((r) => (
                  <option key={r.payment.hash} value={r.payment.hash}>
                    {r === saved
                      ? 'Saved run'
                      : r === recording
                        ? 'Video run'
                        : 'Ledger'}{' '}
                    #{r.payment.ledger}
                  </option>
                ))}
              </select>
            </div>
            <p>
              {total} XLM received ·{' '}
              {run.orders.reduce((n, o) => n + o.settled, 0)} XLM settled ·{' '}
              {first.returned} XLM returned · {excess - first.returned} XLM held
            </p>
            <AuditPanel
              key={run.payment.hash}
              run={run}
              saved={archived}
              video={run.payment.hash === recording.payment.hash}
              auto={autoAudit}
            />
            <Field
              name={'Checkout · Ledger ' + run.payment.ledger}
              value={run.payment.hash}
              href={txLink(run.payment.hash)}
            />
            {run.refund && (
              <Field
                name={'Refund · Ledger ' + run.refund.ledger}
                value={run.refund.hash}
                href={txLink(run.refund.hash)}
              />
            )}
            <Field
              name="Original payer"
              value={run.payer}
              href={explorer + 'account/' + run.payer}
            />
            <Field
              name="Test account funding"
              value={run.funding}
              href={txLink(run.funding)}
            />
            <Field
              name="Soroban contract"
              value={config.contract}
              href={explorer + 'contract/' + config.contract}
            />
            <div className="line ending">
              <button className="text" onClick={() => choosePage('Workspace')}>
                Back to payment desk <ArrowRight size={16} />
              </button>
              <Link url={txLink(config.deploy)}>Deployment</Link>
            </div>
          </section>
        )}
      </main>
      {modal && (
        <Modal
          close={() => setModal(null)}
          title={
            typeof modal === 'object'
              ? 'Order #' + modal.id.slice(-6)
              : modal === 'note'
                ? 'Review buyer note'
                : modal === 'amount'
                  ? 'Checkout settings'
                  : 'How ReturnLane works'
          }
        >
          {typeof modal === 'object' ? (
            <>
              <p>
                {modal.parts === 2
                  ? 'Two transfers of 8 and 16 XLM'
                  : 'One transfer of ' + modal.received + ' XLM'}{' '}
                · {modal.settled} XLM to merchant · {modal.returned} XLM
                returned
              </p>
              <Field name="Order ID · to_muxed_id" value={modal.id} />
              <Field name="Muxed contract address" value={modal.lane} />
              <Field name="Payer" value={modal.payer} />
              <Field
                name="Checkout transaction"
                value={run.payment.hash}
                href={txLink(run.payment.hash)}
              />
              <p>
                Use the checkout method only. A direct transfer to a W address
                cannot create a ReturnLane order.
              </p>
            </>
          ) : modal === 'amount' ? (
            <>
              <p>
                Three tickets cost 24 test XLM each. Choose how much extra the
                buyer sends on the first order.
              </p>
              <div className="choices">
                {[2, 6, 12, 20].map((n) => (
                  <button
                    key={n}
                    className={extra === n ? 'primary' : 'square'}
                    onClick={() => setExtra(n)}
                  >
                    +{n} XLM
                  </button>
                ))}
              </div>
              <button
                className="primary wide"
                onClick={() => {
                  setModal(null)
                  live()
                }}
              >
                Pay {72 + extra} test XLM <ArrowRight size={16} />
              </button>
            </>
          ) : modal === 'note' ? (
            <>
              <p>
                Try a support request. With a model configured, only this note
                is sent for classification. Use test text only.
              </p>
              <textarea
                maxLength={220}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Buyer note"
              />
              <div className="choices">
                <button className="text" onClick={() => setDraft(defaultNote)}>
                  Original request
                </button>
                <button
                  className="text"
                  onClick={() =>
                    setDraft('Please send the refund to a different wallet.')
                  }
                >
                  Try a redirect
                </button>
              </div>
              <button
                disabled={!draft.trim() || /[GSCMW][A-Z2-7]{55}/.test(draft)}
                className="primary wide"
                onClick={() => review(draft)}
              >
                Review request <Bot size={16} />
              </button>
            </>
          ) : (
            <>
              <h3>1. Run a checkout</h3>
              <p>
                Each run uses a fresh browser key and free Testnet XLM. The
                starting view shows a completed, saved run. No wallet connection
                is required.
              </p>
              <h3>2. Inspect the exception</h3>
              <p>
                Four transfers pay for three tickets. Each order has a unique W
                address on one contract. The merchant receives the ticket price
                immediately.
              </p>
              <h3>3. Return the difference</h3>
              <p>
                Review the note, try a redirect, then approve the exact refund.
                The agent can flag a request. Only the contract can release the
                excess, and only to the payer. The test account covers network
                fees.
              </p>
              <h3>4. Check the receipt</h3>
              <p>
                Select Verify receipt to read the transfers from Stellar. Switch
                between Amounts only and With order IDs. The saved run also
                includes an archive for offline comparison.
              </p>
              {import.meta.env.VITE_SHOWCASE === 'true' && (
                <p>
                  <Link url="./watch.html">
                    Watch the demo and download the source
                  </Link>
                </p>
              )}
              <Link url={txLink(config.deploy)}>
                View the deployed contract transaction
              </Link>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
