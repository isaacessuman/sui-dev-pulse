// Display info per check id (kept in sync with lib/checks.mjs).
const N = ['mainnet', 'testnet', 'devnet'];
export const NAMES = {
  ...Object.fromEntries(N.map((n) => [`graphql-${n}`, { group: 'GraphQL', name: `GraphQL (${n})`, network: n }])),
  ...Object.fromEntries(N.map((n) => [`grpc-${n}`, { group: 'gRPC', name: `gRPC full node (${n})`, network: n }])),
  'faucet-testnet': { group: 'Faucet', name: 'Faucet (testnet)', network: 'testnet' },
  'faucet-devnet': { group: 'Faucet', name: 'Faucet (devnet)', network: 'devnet' },
  'faucet-web': { group: 'Faucet', name: 'faucet.sui.io web page', network: 'all' },
  'walrus-agg-testnet': { group: 'Walrus', name: 'Walrus aggregator (testnet)', network: 'testnet' },
  'walrus-pub-testnet': { group: 'Walrus', name: 'Walrus publisher (testnet)', network: 'testnet' },
  'walrus-agg-mainnet': { group: 'Walrus', name: 'Walrus aggregator (mainnet)', network: 'mainnet' },
  'explorer-suiscan-testnet': { group: 'Explorers', name: 'Suiscan (testnet page loads)', network: 'testnet' },
  'explorer-suivision-testnet': { group: 'Explorers', name: 'SuiVision (testnet page loads)', network: 'testnet' },
  'official-status': { group: 'Official', name: 'status.sui.io (validators + public RPC)', network: 'all' },
};
