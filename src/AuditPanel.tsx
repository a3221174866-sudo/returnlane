import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  LoaderCircle,
  ScanLine,
} from 'lucide-react'
import type { Proof } from './audit'
import type { Run } from './network'
import './audit.css'

type Source = 'rpc' | 'archive'
export function AuditPanel({
  run,
  saved,
  video,
  auto,
}: {
  run: Run
  saved: boolean
  video: boolean
  auto: boolean
}) {
  const [result, setResult] = useState<{ proof: Proof; source: Source }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tagged, setTagged] = useState(true)
  const [example, setExample] = useState(0)
  const started = useRef(false)
  async function verify(source: Source) {
    setBusy(true)
    setResult(undefined)
    setError('')
    setTagged(true)
    setExample(0)
    try {
      const proof =
        source === 'rpc'
          ? await (await import('./evidence')).verifyLive(run)
          : (await import('./audit')).reconcile(
              run,
              video
                ? (await import('../docs/recording-events.json')).default
                : (await import('./archive.json')).default,
            )
      setResult({ proof, source })
    } catch (e) {
      const reason =
        e instanceof Error && e.message.startsWith('Mismatch in ')
          ? e.message
          : source === 'rpc'
            ? 'Testnet history or order data unavailable.'
            : 'Saved evidence unreadable.'
      setError(
        reason +
          ' No match confirmed. ' +
          (saved
            ? 'Try the archived events.'
            : 'Try again or start a fresh checkout.'),
      )
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (auto && !started.current) {
      started.current = true
      void verify('rpc')
    }
  }, [auto])
  async function download() {
    if (!result) return
    const text = (await import('./audit')).csv(run, result.proof, result.source)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([text], { type: 'text/csv;charset=utf-8' }),
    )
    a.download =
      'returnlane-' + run.payment.ledger + '-' + result.source + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  if (!run.refund)
    return (
      <div className="audit-start">
        Complete the refund to compare all transfers with the three orders.
      </div>
    )
  const proof = result?.proof
  const live = result?.source === 'rpc'
  return (
    <div className="audit">
      <div className="audit-top">
        <div>
          <h3>
            <ScanLine size={19} />
            Match the transfers
          </h3>
          <p>Read only · No wallet or test funds needed</p>
        </div>
        <div className="audit-tools">
          {saved && (
            <button
              className="text"
              disabled={busy}
              onClick={() => verify('archive')}
            >
              <Database size={15} />
              Replay archive
            </button>
          )}
          <button
            className="primary"
            disabled={busy}
            onClick={() => verify('rpc')}
          >
            {busy ? (
              <LoaderCircle size={15} className="spin" />
            ) : (
              <ScanLine size={16} />
            )}
            Verify on Stellar
          </button>
        </div>
      </div>
      {error && (
        <p className="audit-error" role="alert">
          {error}
        </p>
      )}
      {busy && (
        <p className="audit-wait" role="status">
          Checking the payment and refund…
        </p>
      )}
      {proof && (
        <div className="audit-body">
          <div
            className={'audit-source ' + (live ? '' : 'archived')}
            role="status"
          >
            <CheckCircle2 size={17} />
            {live
              ? 'Live RPC · 3 order records matched'
              : 'Archive only · No live query'}{' '}
            · {proof.transfers} asset transfers
          </div>
          <div className="audit-count">
            <div aria-live="polite">
              <strong>{proof.counts[tagged ? 1 : 0]}</strong>{' '}
              {tagged ? 'matching assignment' : 'possible assignments'}
            </div>
            <div className="switches">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  aria-pressed={tagged === v}
                  onClick={() => setTagged(v)}
                >
                  {v ? 'With order IDs' : 'Amounts only'}
                </button>
              ))}
            </div>
          </div>
          <div className="audit-rows">
            <div className="audit-row heading">
              <span>Deposits · XLM</span>
              <span />
              <span>Ticket</span>
              <span>Seller</span>
              <span>Return</span>
            </div>
            {run.orders.map((o) => (
              <div
                key={o.id}
                className={'audit-row' + (tagged ? '' : ' illustrative')}
              >
                <span>
                  {proof.deposits
                    .filter((d) => d.id === o.id)
                    .map((d) => (
                      <b key={d.amount}>{d.amount}</b>
                    ))}
                </span>
                <ArrowRight size={16} />
                <span title={tagged ? o.id : undefined}>
                  {tagged
                    ? '#' + o.id.slice(-6)
                    : 'Ticket ' +
                      'ABC'[
                        proof.examples[example][
                          proof.deposits.findIndex((d) => d.id === o.id)
                        ]
                      ]}
                </span>
                <span>{o.settled}</span>
                <span>{o.returned}</span>
              </div>
            ))}
          </div>
          <p>
            {tagged
              ? 'The 8 and 16 XLM deposits carry the same to_muxed_id. Each ticket settles once.'
              : 'Each ticket costs 24 XLM. A, B and C are hypothetical labels. Try another matching arrangement.'}
          </p>
          <div className="audit-bottom">
            <span>
              {tagged
                ? 'Original payer · ' +
                  run.payer.slice(0, 5) +
                  '…' +
                  run.payer.slice(-5)
                : 'Example ' +
                  (example + 1) +
                  ' of ' +
                  proof.examples.length +
                  ' · IDs hidden'}
            </span>
            {tagged ? (
              <button className="text" onClick={download}>
                <Download size={16} />
                Export CSV
              </button>
            ) : (
              <button
                className="text"
                onClick={() =>
                  setExample((example + 1) % proof.examples.length)
                }
              >
                Next example <ArrowRight size={16} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
