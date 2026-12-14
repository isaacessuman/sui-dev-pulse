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

Also on the page:

- **Migrate to GraphQL**: 12 common JSON-RPC calls with their GraphQL replacement. Every query is re-run against live testnet every hour, and each card shows whether it currently works. There is a "Run on testnet" button in the browser. A companion to the [official migration guide](https://docs.sui.io/develop/accessing-data/json-rpc-migration), not a replacement.
- **Tested fixes**: errors devs hit, with fixes we reproduced, and how and when each was verified.

## Safety
All checks are read-only. Nothing signs a transaction, requests coins or touches a private key. The faucet check only reads the free `GET /v3/challenge` endpoint, plus the faucet address balance via GraphQL.

## Run locally
```bash
node scripts/local.mjs          # runs all checks + migration tests, writes public/data/latest.json
npx http-server public -p 8787  # open http://localhost:8787
```

## Deploy (Netlify + Supabase)
1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Deploy this folder to Netlify. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as environment variables (server side only).
3. `netlify/functions/check-scheduled.mjs` runs every 5 minutes; `/api/status` serves the page. Without Supabase, `/api/status` falls back to a live run (no history).

## Not affiliated
Community project. Not affiliated with, or endorsed by, Mysten Labs or the Sui Foundation. If a check is wrong, open an issue.

MIT licensed.
