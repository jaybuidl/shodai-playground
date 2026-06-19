# Shodai Playground

A hands-on evaluation of the [Shodai Agreements](https://developers.shodai.network) MCP server —
authoring, validating, deploying, and operating verifiable on-chain agreements. The worked example
reproduces the **Kleros Escrow V2 transaction lifecycle** as a Shodai agreement.

> Deep operational detail for AI agents lives in [`CLAUDE.md`](./CLAUDE.md). This README is the
> human-facing orientation.

## Prerequisites

- **Node 22+** (built-in `fetch`) and `npm install` (only dependency: `viem`).
- A **testnet** Shodai API key in `.env` as `SHODAI_API_KEY=cns_pk_...`. Keys are environment-bound;
  this one only works with `environment: "testnet"`.

## The MCP server

Installed at **project scope** in [`.mcp.json`](./.mcp.json) (header is a `${SHODAI_API_KEY}`
reference, so no secret is in the repo). To use the native `mcp__shodai__*` tools in Claude Code:

```bash
set -a; source .env; set +a && claude   # key must be in the env; Claude Code does NOT read .env
```

Approve the `shodai` server when first prompted. Every tool call must pass `environment: "testnet"`.

## The escrow pilot

[`escrow-pilot.json`](./escrow-pilot.json) maps Kleros Escrow V2 onto what Shodai can enforce
(scope: core path + single dispute, arbitrator-ruling-only):

- **Roles:** buyer (sender), seller (receiver), arbitrator (the "verifier").
- **States:** `NO_DISPUTE → RESOLVED`, and `NO_DISPUTE → DISPUTED → RESOLVED`.
- **Inputs:** `releasePayment`, `reimburse`, `executeAfterDeadline`, `raiseDispute`,
  `submitEvidence`, `ruling` (carries the buyer/seller award split).

Why it looks the way it does — three Shodai platform constraints (v0.1.0):
1. Only `isValid(input)` transitions (no timeouts/automatic) → time steps become signed actions.
2. No fund custody / no on-chain arithmetic → amounts are attested facts + proof, not a balance.
3. No built-in Kleros arbitration → the arbitrator is a participant whose signed `ruling` resolves.

### Deploy / operate

```bash
node prepare_dump.mjs   # creates wallets + the EIP-712 permit payload (prepare_result.json)
node deploy.mjs         # signs locally (viem) and deploys; deployment is gasless via the permit relay
```

**Deployed instance** (Linea Sepolia, chainId 59141):

| | |
|---|---|
| Agreement ID | `e11d500e-b0e8-4740-a0c7-ff34f2d09b32` |
| On-chain address | `0xa70Ba6E8CaBc4cc61Ec2750D74D3A363dc1794B8` |
| State | `NO_DISPUTE` |
| Explorer | https://sepolia.lineascan.build/address/0xa70Ba6E8CaBc4cc61Ec2750D74D3A363dc1794B8 |

## Status & next steps

- ✅ Authored, validated (`warnings: []`), preflight-clean, and **deployed** to Linea Sepolia.
- ⏭️ **Next:** drive the dispute-path lifecycle on the live instance (`raiseDispute → submitEvidence
  → ruling`) to confirm runtime behavior — in particular the `submitEvidence` `DISPUTED→DISPUTED`
  self-loop, the one piece still unverified.

## Security notes

`.env` and `.wallets.testnet.json` are secrets and are gitignored (the wallet keys are throwaway
testnet keys with no value). `.mcp.json` is safe to commit.
