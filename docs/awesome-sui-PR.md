PR title: Add Sui Dev Pulse to dApp Development > Misc

# Sui Dev Pulse

## Tooling Category

- [ ] AI
- [x] dApp Development
- [ ] Explorer
- [ ] IDE
- [ ] Indexer
- [ ] Oracle
- [ ] SDK
- [ ] Walrus
- [ ] Infrastructure as Code

## Homepage or Repo or Download Link

- Homepage: https://sui-dev-pulse.netlify.app
- Repo: https://github.com/isaacessuman/sui-dev-pulse

## Description

A read-only status page for the developer services that status.sui.io doesn't cover. The same questions keep coming up in the Sui Discord: "is testnet down or is it just me?", "the faucet said success but I have 0 coins", "my JSON-RPC calls suddenly fail". This gives devs one place to check.

## Features

- Checks the faucets (with how much SUI they have left), GraphQL, gRPC, Walrus and the explorers on mainnet, testnet and devnet every 5 minutes, with 24h and 30-day history.
- Tells rate limiting apart from real outages: a throttled reply shows as "Rate limited", not as down.
- JSON-RPC to GraphQL section: 12 common calls side by side, each tested against testnet every hour.
- Paste an error and get the likely cause and fix.
- Read-only: it never signs anything or requests coins. Open source and marked as a community project.

## Documentation or Tutorial

README: https://github.com/isaacessuman/sui-dev-pulse#readme

## Latest Version Number of Sui Tested On

Testnet protocol version 146 (Dec 14, 2026). Checks run live against all three networks.
