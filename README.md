# Sui Dev Pulse

**Is it me, or is testnet down?** A community health page for the Sui services developers actually hit day to day. The official [status.sui.io](https://status.sui.io) covers validators and public RPC nodes; this covers the rest:

| Area | What is checked (every 5 minutes) |
|---|---|
| Faucet | testnet + devnet: the proof-of-work challenge answers, payout per request, and **how much SUI the faucet has left** (warns before it runs dry); faucet.sui.io loads |
| GraphQL | mainnet, testnet, devnet: responds, and how many seconds the latest checkpoint is behind live (catches a stalled indexer) |
| gRPC | mainnet, testnet, devnet full nodes: `LedgerService/GetServiceInfo` |
| Walrus | testnet aggregator + publisher, mainnet aggregator |
| Explorers | Suiscan and SuiVision testnet pages load |
| Official | status.sui.io summary, shown alongside |

Public Sui endpoints are rate limited. If one throttles our checker (HTTP 429, gRPC `RESOURCE_EXHAUSTED`, "too many requests"), the check shows **Rate limited** instead of Slow or Down, and it doesn't count against uptime. A single Slow reading can also be throttling; if it still shows on the next run, it's real.

Also on the page:

- **Migrate to GraphQL**: 12 common JSON-RPC calls with their GraphQL replacement. Every query is re-run against live testnet every hour, and each card shows whether it currently works. Each card has Copy, Copy as curl and a ▶ Run button that queries testnet from your browser. A companion to the [official migration guide](https://docs.sui.io/develop/accessing-data/json-rpc-migration), not a replacement.
- **Fix an error**: paste an error message and get the matching fix (why, fix, a command to try), each reproduced by us with how and when it was verified.

Live at https://sui-dev-pulse.netlify.app

## Safety
All checks are read-only. Nothing signs a transaction, requests coins or touches a private key. The faucet check only reads the free `GET /v3/challenge` endpoint, plus the faucet address balance via GraphQL.

## Run locally
```bash
npm install
node scripts/local.mjs          # runs all checks + migration tests, writes public/data/latest.json
npx http-server public -p 8787  # open http://localhost:8787
```
`public/data/latest.json` is a local-preview snapshot. The page only reads it on localhost, and the live site returns 404 for `/data/*`, so an old snapshot is never shown as current status.

## Deploy (Netlify)
1. Deploy this folder to Netlify. No environment variables or database needed.
2. `netlify/functions/check-scheduled.mjs` runs every 5 minutes and stores history in [Netlify Blobs](https://docs.netlify.com/blobs/overview/) (last 24h of results, 90 days of daily uptime). GraphQL examples are re-tested about hourly.
3. `/api/status` serves the page from that history. With no history yet it runs the checks live, with an 8s limit.

## Not affiliated
Community project. Not affiliated with, or endorsed by, Mysten Labs or the Sui Foundation. If a check is wrong, open an issue.

MIT licensed.
