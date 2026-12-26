# ReturnLane

**Three tickets. Four transfers. One refund to the original payer.**

[Hosted checkout](https://returnlane-stellar.workspace-586640.chatgpt.site/) · [Recorded receipt](docs/recording.json) · [Three-row CSV](docs/reconciliation.csv) · [Operator walkthrough](docs/OPERATOR.md)

A ticket costs 24 XLM. A buyer sends 30 and asks support to refund the difference to another wallet. Meanwhile, a second order arrives in full and a third arrives in two installments. How does the operator match the payments and know who should get the extra six?

Hide the order IDs and six assignments fit those amounts. Put them back and only one fits. ReturnLane uses a Stellar muxed contract address for each order. The checkout settles the ticket price and keeps the surplus tied to the payer. A refund agent reviews the buyer's message. Even if it gets the message wrong, the contract can only release the exact excess to the account that paid.

![The recorded checkout after settlement. The merchant received 72 XLM and the buyer got 6 XLM back.](docs/desk.png)

## Verify first, without a wallet

The hosted checkout may run an earlier build. To reproduce every step from this revision use Node 24, run `npm ci && npm run dev`, then open the printed URL. For a self-contained copy, run `npm run portable` and open `portable/ReturnLane.html`.

Select **Verify receipt** on the payment desk, or open **Receipts** and select **Video run #6446754** → **Verify on Stellar**. For the recorded run, you can also open the app URL with `#recording` appended. The client reads two transactions and three orders. **Amounts only** lets you cycle through all six assignments. **With order IDs** resolves the two parts of ticket #582025 and enables **Export CSV**.

If Testnet history has expired, choose **Replay archive** for either bundled receipt. This checks the archived XDR locally and labels the result. It cannot attest to today's chain state. The full source includes the [recording's event data](docs/recording-events.json) and [the assumptions behind the comparison](docs/ARCHITECTURE.md).

## Try a real checkout

1. Select **Run live checkout**. The starting view shows a saved run. Your new run uses a temporary browser key and free XLM from Friendbot. No sign-in, wallet or API key is required.
2. Inspect the split order. Its 8 and 16 XLM transfers carry the same order ID. The first order has 6 XLM left over.
3. Select **Review buyer note**, **Try a redirect**, then **Review request**. Approval pauses. Try **Simulate redirect** and **Simulate overclaim** in **Safeguards**.
4. Return to **Workspace**. Review the **Original request**, approve the 6 XLM refund, then try **Test duplicate refund**. Open **Receipts** to inspect the transactions or download JSON.

For the shortest path, go straight from checkout to approval. Live timing depends on Friendbot and ledger close times. A network failure displays an error. The saved receipt remains available for inspection.

## Why Stellar

Protocol 30 gives a Soroban contract multiple W addresses. Each combines one base contract with a 64-bit order ID. The native Stellar Asset Contract emits that ID as `to_muxed_id` on each incoming transfer. ReturnLane can reconcile installments without a separate account per order. [Stellar documents](https://developers.stellar.org/docs/build/guides/transactions/pooled-accounts-muxed-accounts-memos) how W addresses carry an ID into contract calls.

| Order | Deposits in XLM | Merchant | Held after checkout | Returned |
| --- | ---: | ---: | ---: | ---: |
| Overpaid | 30 | 24 | 6 | 6 |
| Exact | 24 | 24 | 0 | 0 |
| Split | 8 + 16 | 24 | 0 | 0 |
| Total | 78 | 72 | 6 | 6 |

The four incoming transfers and three merchant payouts happen in one atomic checkout. The refund is a second transaction. These figures exclude the network fees paid by the temporary account.

```mermaid
flowchart LR
  B[Buyer in browser] -->|Signed pay with four installments| C[ReturnLane on Soroban]
  C -->|Transfer to each W address| S[Stellar Asset Contract]
  S -->|Three ticket prices| M[Merchant]
  C -->|Payer and balance per ID| O[(Order records)]
  N[Buyer note] --> A[Rules and optional model]
  A -->|Intent only| U[Operator review]
  O --> U
  U -->|Simulate and approve| C
  C -->|Exact excess via asset contract| B
  S -->|Transfer events| V[Receipt verifier]
  O --> V
```

**Use the checkout method.** A direct transfer to a W address emits a token event but does not invoke the checkout or create order credit. Never send real funds. See [contract invariants and limitations](docs/ARCHITECTURE.md).

## Verify the recording

The starting screen and the recorded live checkout have different receipts. Both were executed on Stellar Testnet.

| Evidence | Checkout | Refund |
| --- | --- | --- |
| [Saved example](src/receipt.json) | [Ledger 6398476](https://stellar.expert/explorer/testnet/tx/ba3fb947fbb87cd62ca1f046a92223a91727ea42073b9a8f85d5ff1aa7b77fb7) | [Ledger 6398478](https://stellar.expert/explorer/testnet/tx/254d888e6c621d6596b0ff43dabc4cee4af203e834b9eaa64551cc9f4ebe1051) |
| [Video run](docs/recording.json) | [Ledger 6446754](https://stellar.expert/explorer/testnet/tx/9fb14fc73d1eb03e9fac48ba39b997ecc5ddcd418e0871434099cbc281a6ea1d) | [Ledger 6446767](https://stellar.expert/explorer/testnet/tx/abec3b5df658f86d04d38e5c9715973684161c24d1091b9a29df623d016a7524) |

**Soroban contract** [`CAIG35XZBEZQKUJQHHUXL7AIEWEOK3RFUVVFGLZJLVBAZD2B2QRINWH2`](https://stellar.expert/explorer/testnet/contract/CAIG35XZBEZQKUJQHHUXL7AIEWEOK3RFUVVFGLZJLVBAZD2B2QRINWH2) · [Deployment](https://stellar.expert/explorer/testnet/tx/9fba52d1b2e9ae8facc9e65e13ce1150681f79153fc97069f5f2d15d51d7c606)

From a fresh checkout of this repository, use Node 24 and npm.

```sh
npm ci
npm test
npm run build
npm run verify
npm run verify -- docs/recording.json
npm run dev
```

Open the local URL printed by Vite. For a new completed run, replace `docs/recording.json` with the path to the downloaded receipt. The verifier checks the live Wasm hash and configuration, three order records, transaction envelopes, amounts, payer, W addresses and available asset events. If RPC event history has expired, it explicitly reports the reduced Horizon envelope check. A Testnet reset or expired state can invalidate old evidence.

The recorded rejections are unsigned RPC simulations. They have ledger numbers and error codes, never transaction hashes. The verifier repeats redirect (6) and replay (7) against the closed order. Use a fresh run to test overclaim (8) before refunding.

## Tests and deployment

| Command | What it exercises |
| --- | --- |
| `npm test` | Local policy, provider adapters, both archived runs, 50 excess amounts, mismatches and CSV reproduction |
| `npm run test:archive` | Read-only browser test with the RPC disconnected. Start Vite and install Playwright Chromium first. |
| `node scripts/sponsor-browser.mjs` | Reload after paying 12 XLM extra, review again and use a distinct fee sponsor. Same browser setup. |
| `cargo test --locked --manifest-path contract/Cargo.toml` | Authorization, conservation, rollback, partial orders and invalid refunds |
| `npm run contract` | Build the Wasm with Stellar CLI and Rust |
| `npm run smoke` | Fresh Testnet payment, three refusal checks and refund from the command line |
| `npx playwright install chromium` then `npm run browser` | Fresh browser, desktop and mobile widths, live Testnet checkout and receipt export. Start Vite first. |

### What happens if the operator reloads the page?

During a separate Testnet run the buyer [paid an extra 12 XLM](https://stellar.expert/explorer/testnet/tx/43983f76c3f85e7e2ba0eeb2b4cf20542d82167bbf26017638c6fec8f6b76c62). After a page reload the browser required a new review. A different account covered the fee for [the return to the original payer](https://stellar.expert/explorer/testnet/tx/f323cf05a92db31e991d1b98ea4b58702b06e41d850409b659f8a7cea1e4ddcd). This requires the same browser's retained receipt. No private key is restored.

### Scope

The static release runs in **Rules only** mode. For optional model classification, copy `.env.example` to `.env.local`, set the server-only model, API key and optional endpoint, then restart Vite. A hosted model can label a note as return, redirect or review. It receives no signing key or transaction tools. The client ignores any proposed amount or address. An unavailable provider falls back to the displayed rules mode.

The merchant and ticket price are fixed. The approval button controls this interface. Any fee sponsor can trigger an exact return to the original payer directly on-chain. The demo does not issue tickets or authenticate support messages. It has not been audited for production use.

See [deployment, environment variables and Testnet recovery](docs/DEPLOY.md) for static hosting, Vercel and contract setup. Built with React, TypeScript, Stellar SDK and Rust. Licensed under [MIT](LICENSE).
