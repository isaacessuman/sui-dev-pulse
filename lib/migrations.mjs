// JSON-RPC -> GraphQL migration cookbook.
// Every GraphQL query below is run against live testnet by runMigrationTests();
// the page shows when each one last passed. {{ADDRESS}} and {{DIGEST}} are filled
// in at test time with a real testnet address and the latest transaction digest.

export const EXAMPLE_ADDRESS = '0x059e21c19f9a8233f4fcbc11fba713c022dcf9d3632961b7ac7836a9ffa8d94f'; // testnet faucet (public)

export const MIGRATIONS = [
  {
    id: 'chain-id', title: 'Chain identifier', rpc: 'sui_getChainIdentifier', rpcParams: [],
    graphql: `{\n  chainIdentifier\n}`,
    check: (d) => typeof d.chainIdentifier === 'string' && d.chainIdentifier.length > 20,
  },
  {
    id: 'latest-checkpoint', title: 'Latest checkpoint', rpc: 'sui_getLatestCheckpointSequenceNumber', rpcParams: [],
    graphql: `{\n  checkpoint {\n    sequenceNumber\n    timestamp\n  }\n}`,
    note: 'With no arguments, `checkpoint` returns the latest one. You also get its timestamp for free.',
    check: (d) => Number(d.checkpoint?.sequenceNumber) > 0,
  },
  {
    id: 'gas-price', title: 'Reference gas price', rpc: 'suix_getReferenceGasPrice', rpcParams: [],
    graphql: `{\n  epoch {\n    epochId\n    referenceGasPrice\n  }\n}`,
    check: (d) => Number(d.epoch?.referenceGasPrice) > 0,
  },
  {
    id: 'balance', title: 'SUI balance of an address', rpc: 'suix_getBalance', rpcParams: ['{{ADDRESS}}', '0x2::sui::SUI'],
    graphql: `{\n  address(address: "{{ADDRESS}}") {\n    balance(coinType: "0x2::sui::SUI") {\n      totalBalance\n    }\n  }\n}`,
    note: '`coinType` is required. `totalBalance` includes address balance (funds that are not coin objects, e.g. faucet payouts).',
    check: (d) => d.address?.balance?.totalBalance != null,
  },
  {
    id: 'all-balances', title: 'All balances of an address', rpc: 'suix_getAllBalances', rpcParams: ['{{ADDRESS}}'],
    graphql: `{\n  address(address: "{{ADDRESS}}") {\n    balances(first: 10) {\n      nodes {\n        coinType { repr }\n        totalBalance\n      }\n    }\n  }\n}`,
    note: 'Paginated: use `pageInfo { hasNextPage endCursor }` and `after:` to page through.',
    check: (d) => Array.isArray(d.address?.balances?.nodes) && d.address.balances.nodes.length > 0,
  },
  {
    id: 'object', title: 'Read an object', rpc: 'sui_getObject', rpcParams: ['0x6', { showType: true, showContent: true }],
    graphql: `{\n  object(address: "0x6") {\n    address\n    version\n    digest\n    asMoveObject {\n      contents {\n        type { repr }\n        json\n      }\n    }\n  }\n}`,
    note: '`json` gives you the Move struct fields as JSON (the old `showContent`).',
    check: (d) => d.object?.asMoveObject?.contents?.type?.repr?.includes('clock::Clock'),
  },
  {
    id: 'multi-object', title: 'Read several objects', rpc: 'sui_multiGetObjects', rpcParams: [['0x5', '0x6'], { showType: true }],
    graphql: `{\n  multiGetObjects(keys: [{ address: "0x5" }, { address: "0x6" }]) {\n    address\n    version\n  }\n}`,
    check: (d) => Array.isArray(d.multiGetObjects) && d.multiGetObjects.length === 2,
  },
  {
    id: 'owned-objects', title: 'Objects owned by an address', rpc: 'suix_getOwnedObjects', rpcParams: ['{{ADDRESS}}', { options: { showType: true } }],
    graphql: `{\n  address(address: "{{ADDRESS}}") {\n    objects(first: 5) {\n      nodes {\n        address\n        version\n        contents { type { repr } }\n      }\n      pageInfo { hasNextPage endCursor }\n    }\n  }\n}`,
    note: 'Filter by type with `objects(filter: { type: "0x2::coin::Coin<0x2::sui::SUI>" })`. SUI held as address balance does NOT appear here as coin objects.',
    check: (d) => Array.isArray(d.address?.objects?.nodes),
  },
  {
    id: 'transaction', title: 'Look up a transaction', rpc: 'sui_getTransactionBlock', rpcParams: ['{{DIGEST}}', { showEffects: true }],
    graphql: `{\n  transaction(digest: "{{DIGEST}}") {\n    digest\n    sender { address }\n    effects {\n      status\n      checkpoint { sequenceNumber }\n      gasEffects {\n        gasSummary { computationCost storageCost storageRebate }\n      }\n    }\n  }\n}`,
    note: '`sender` is null for system transactions.',
    check: (d) => ['SUCCESS', 'FAILURE'].includes(d.transaction?.effects?.status),
  },
  {
    id: 'events', title: 'Recent events', rpc: 'suix_queryEvents', rpcParams: [{ All: [] }, null, 5, true],
    graphql: `{\n  events(last: 5) {\n    nodes {\n      sender { address }\n      timestamp\n      contents {\n        type { repr }\n        json\n      }\n    }\n  }\n}`,
    note: 'Narrow it with `events(filter: { type: "0xPKG::module::Event" })` or `sender:`.',
    check: (d) => Array.isArray(d.events?.nodes) && d.events.nodes.length > 0,
  },
  {
    id: 'dynamic-fields', title: 'Dynamic fields of an object', rpc: 'suix_getDynamicFields', rpcParams: ['0x5', null, 5],
    graphql: `{\n  object(address: "0x5") {\n    dynamicFields(first: 5) {\n      nodes {\n        name { type { repr } json }\n      }\n    }\n  }\n}`,
    check: (d) => Array.isArray(d.object?.dynamicFields?.nodes) && d.object.dynamicFields.nodes.length > 0,
  },
  {
    id: 'package-modules', title: 'Modules in a package', rpc: 'sui_getNormalizedMoveModulesByPackage', rpcParams: ['0x2'],
    graphql: `{\n  package(address: "0x2") {\n    modules(first: 50) {\n      nodes { name }\n    }\n  }\n}`,
    check: (d) => d.package?.modules?.nodes?.some((m) => m.name === 'coin'),
  },
];

export function rpcRequestText(m) {
  return JSON.stringify({ jsonrpc: '2.0', id: 1, method: m.rpc, params: m.rpcParams }, null, 2);
}

export async function runMigrationTests(network = 'testnet') {
  const url = `https://graphql.${network}.sui.io/graphql`;
  const post = (query) => fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }), signal: AbortSignal.timeout(5000),
  }).then((r) => r.json());
  let digest = null;
  try { digest = (await post('{ transactions(last: 1) { nodes { digest } } }')).data.transactions.nodes[0].digest; } catch { /* handled below */ }
  // All examples in parallel, 5s each, so a run takes seconds, not minutes.
  const results = await Promise.all(MIGRATIONS.map(async (m) => {
    const query = m.graphql.replaceAll('{{ADDRESS}}', EXAMPLE_ADDRESS).replaceAll('{{DIGEST}}', digest || 'none');
    let pass = false, error = null;
    try {
      const r = await post(query);
      if (r.errors?.length) error = r.errors[0].message;
      else pass = !!m.check(r.data || {});
      if (!pass && !error) error = 'unexpected response shape';
    } catch (e) { error = String(e?.message || e); }
    return { id: m.id, pass, error };
  }));
  return { network, testedAt: new Date().toISOString(), results };
}
