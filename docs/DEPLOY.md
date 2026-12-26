# Deployment and verification

## Web client

Use Node 24 and run `npm ci && npm run build`. The output goes to `dist/`. The build contains public addresses and one historical Testnet receipt. The browser creates and signs for disposable Testnet accounts. A deployer key is never needed on a web host.

- **Static site** — Build with `VITE_STATIC=true npm run build` and serve `dist/` over HTTPS. This skips the optional intent endpoint entirely. The public demonstration uses this mode.
- **Vercel** — Import the repository root as a Vite app or run `npx vercel deploy --prod` from that root after logging in. The root `api/intent.mjs` is a Node function. Use a production domain accessible without login. Leave `VITE_STATIC` unset.
- **Model classification** — The three server variables in `.env.example` are optional. `RETURNLANE_MODEL` and `RETURNLANE_API_KEY` select a small hosted model. `RETURNLANE_API_URL` accepts an HTTPS Chat Completions endpoint or a Messages endpoint ending in `/messages`. The default is the OpenAI Chat Completions URL. Use an isolated API key with a hard spending cap. Never prefix a key with `VITE_`. Set the variables in the hosting provider's server environment or in a local ignored `.env.local` file. Restart after changes.
- **Smoke test** — Open a private browser window, run a checkout, inspect all three W addresses and try the buyer-note redirect. Restore the original note. Check both invalid proposals under Safeguards before approval, then approve and simulate a replay. Open each receipt in Stellar Expert. Compare the downloaded JSON with the contract entries.

Only the note, limited to 220 characters, is sent for classification. Use test text. Cross-site browser posts are rejected. A small process-local quota and a one-minute cache limit calls within a warm function. For a public model endpoint, enforce a global quota at the provider or edge. The prepared static site makes no model calls.

## Reproduce the contract

The checked-in deployment uses Rust 1.100.1, Stellar CLI 30.0.1, soroban-sdk 30.0.0 and Node 24.22.3. Build from the repository root.

```sh
rustup toolchain install 1.100.1 --profile minimal --component rustfmt,clippy --target wasm32v1-none
export RUSTUP_TOOLCHAIN=1.100.1
cargo test --locked --manifest-path contract/Cargo.toml
npm run contract
shasum -a 256 contract/target/wasm32v1-none/release/returnlane.wasm
npm run verify
```

The verifier compares the live executable hash with the pinned value in `src/network.ts` and checks the local Wasm when present. Different toolchains can produce different bytes. Inspect the discrepancy before changing any pinned value.

## Deploy a separate Testnet instance

The public instance needs no redeployment for a demo. For a fresh Testnet after a reset, use a separate CLI identity. The sample merchant doubles as the deployer. Do not reuse a real wallet.

```sh
stellar keys generate returnlane-demo --network testnet --fund
MERCHANT=$(stellar keys address returnlane-demo)
TOKEN=$(stellar contract id asset --asset native --network testnet)
WASM=contract/target/wasm32v1-none/release/returnlane.wasm
HASH=$(shasum -a 256 "$WASM" | cut -d' ' -f1)
CONTRACT=$(stellar contract deploy --wasm "$WASM" --network testnet --source returnlane-demo --optimize=false -- --merchant "$MERCHANT" --token "$TOKEN" --price 240000000)
stellar contract extend --contract-id "$CONTRACT" --network testnet --source returnlane-demo --ledgers-to-extend 900000
stellar contract extend --wasm-hash "$HASH" --network testnet --source returnlane-demo --ledgers-to-extend 900000
```

Record the actual upload and deployment hashes from CLI output. Replace the deployment values in `src/network.ts`, then run `node scripts/testnet.mjs --save` to generate a matching reference receipt. Run `npm run verify` before publishing. Update receipt links in documentation. The refresh script spends only free Testnet tokens.

Keep the contract code and instance live through judging. Deployment-time extensions move the initial storage cost away from checkout. The payment client refuses fees above one test XLM. If it stops on this guard, inspect rent, network status and TTL before re-running it. A network reset can invalidate all Testnet data. Never relabel old evidence as a fresh run.

## Optional video companion

The standard build runs independently of the movie. The public release adds an optional chapter player. With the release files in a sibling `deliverables` directory, build it from a clean Git checkout as follows.

```sh
VITE_STATIC=true VITE_SHOWCASE=true npm run build
cp docs/watch.html dist/
cp ../deliverables/ReturnLane-cover.png ../deliverables/ReturnLane-demo.mp4 ../deliverables/ReturnLane.en.srt ../deliverables/ReturnLane-script.md dist/
cp ../deliverables/reconciliation.csv ../deliverables/testnet-receipt.json ../deliverables/testnet-verification.txt dist/
git archive --format=zip --prefix=returnlane/ -o dist/ReturnLane-source.zip HEAD
```

Serve `dist/` over HTTPS. The player buffers the small movie locally for chapter navigation on hosts that do not support byte ranges. Check playback, chapter navigation and the downloaded archive in a fresh browser window.

## Preparing the release

The link `./#recording` opens the exact checkout shown in the movie. After running the static build, `npm run portable` writes `portable/ReturnLane.html` separately with scripts, fonts, mark, two example receipts and their event snapshots embedded. Open it directly or serve it over HTTPS. Live actions require connectivity and a browser that permits Testnet access. The portable build omits the film and optional model endpoint.

If you refresh either example, regenerate its archived data while RPC events are still available. Write to a temporary path and validate first. For the default example, run `node scripts/archive.mjs src/receipt.json > new-events.json` and replace `src/archive.json` with the checked result. For the recorded example, pass `docs/recording.json` and update `docs/recording-events.json`, the CSV, media, public links and assertions in the read-only browser test together. Keep older runs identifiable by ledger number. Re-run tests before publishing.
