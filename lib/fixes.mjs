// "I hit this error, what do I do?" Each entry was reproduced by us; `verified` says how and when.
export const FIXES = [
  {
    id: 'jsonrpc-deprecated',
    error: 'Method not found. JSON-RPC on public fullnodes has been deprecated. Please migrate to gRPC or GraphQL endpoints.',
    when: 'Any JSON-RPC call (sui_getObject, suix_getBalance, ...) to fullnode.{mainnet,testnet,devnet}.sui.io',
    fix: 'Public full nodes no longer serve JSON-RPC. Move reads to GraphQL (graphql.<network>.sui.io/graphql) or gRPC (fullnode.<network>.sui.io:443). The Sui CLI already uses gRPC, so it needs no change.',
    try: 'See the "Migrate to GraphQL" tab: 12 common calls, each re-tested every hour.',
    links: [['Official migration guide', 'https://docs.sui.io/develop/accessing-data/json-rpc-migration']],
    verified: 'Reproduced on mainnet with curl, Dec 13 2026.',
  },
  {
    id: 'mldsa-flag',
    error: "error: invalid value 'ml-dsa-65' for '<KEY_SCHEME>': Matching variant not found",
    when: 'Generating a post-quantum key: sui keytool generate ml-dsa-65',
    fix: 'The scheme name has no dashes. Use: sui keytool generate mldsa65  (key flag 7; ed25519 is flag 0).',
    links: [['Post-quantum signatures (docs)', 'https://docs.sui.io/develop/transactions/transaction-auth/post-quantum-signatures']],
    verified: 'Run with sui 1.86.0 in a throwaway config folder, Dec 13 2026.',
  },
  {
    id: 'faucet-zero-coins',
    error: 'Faucet says success, but I have "0 coins" / the SUI is not in my coin list',
    when: 'After using faucet.sui.io, or when a tool lists coin objects only',
    fix: 'The faucet pays into your address balance, not as a new coin object. Query the balance (GraphQL Address.balance, which includes address balance) instead of listing Coin objects. Recent CLI versions show an "address balance" row in sui client gas.',
    links: [['Faucet: how to use', 'https://faucet.sui.io/how-to-use/'], ['Address balances migration', 'https://docs.sui.io/guides/developer/address-balances-migration']],
    verified: 'Faucet docs re-read Dec 13 2026; testnet faucet payout landed as address balance in our test, Dec 13 2026.',
  },
  {
    id: 'faucet-errors',
    error: 'funds_unavailable / not_ready / overloaded / payout_status_unknown',
    when: 'Calling the faucet API (/v3/gas)',
    fix: 'funds_unavailable, not_ready, overloaded: back off and retry later (check the Faucet rows on the Status tab first). payout_status_unknown or a lost response: do NOT grind a new proof. Resubmit the exact same four fields; you may get already_used with the original digest.',
    links: [['Faucet: errors and recovery', 'https://faucet.sui.io/how-to-use/']],
    verified: 'From the official faucet docs, re-read Dec 13 2026.',
  },
  {
    id: 'discord-faucet',
    error: '!faucet in Discord does nothing',
    when: 'Using the old #testnet-faucet / #devnet-faucet bot',
    fix: 'The Discord faucet was retired on Nov 19 2026. Use faucet.sui.io (testnet pays 1 SUI per request, devnet 10, after a short proof-of-work step).',
    links: [['faucet.sui.io', 'https://faucet.sui.io/']],
    verified: 'Retirement message in the Sui Discord (Nov 19 2026); payout amounts read from the live faucet challenge, Dec 13 2026.',
  },
];
