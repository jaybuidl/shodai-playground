# CLAUDE.md

Work style: telegraph; noun-phrases ok; drop filler/grammar; min tokens

## Git

Commits: GPG passphrase prompt hangs (interactive). Use `git -c commit.gpgsign=false commit`. Append `Co-Authored-By: Claude <noreply@anthropic.com>`.

## What this repo is

Playground evaluating Shodai Agreements MCP (`agreements-mcp-server`): author/validate/deploy/operate on-chain agreements. No app — "code" = agreement JSON + Node scripts driving Shodai API over Streamable HTTP MCP.
- Server installed **project scope** (`.mcp.json`) — see "Using the installed MCP server". Pre-install path = raw HTTP (Python helper); still works as fallback + used for signing.
- Current artifact `escrow-pilot.json` = Kleros Escrow V2 lifecycle, deployed Linea Sepolia, **dispute path VERIFIED end-to-end** (instance now terminal `RESOLVED`) — see "Escrow pilot".
- **Strategy (2026-06):** Kleros NOT building own escrow anymore; `EscrowUniversal.sol` (V2) **deprecated**. Direction = make standardized custody-owning escrows (**ERC-8183**, **x402r**) *arbitrable* by Kleros. So this pilot's no-custody design = the *intended* arbitration/record layer, not a shortfall. Full reasoning: `LESSONS.md`; memory [[kleros-escrow-strategy]].

## Connection & auth (every call)

- Endpoint `https://developers.shodai.network/mcp`
- Header `Authorization: Bearer $SHODAI_API_KEY` (key in `.env`, shape `cns_pk_...`)
- Key env-scoped → **testnet only**. Every call needs `environment` arg; wrong/missing → `HTTP 401 Invalid API key`.
- **Stateless**: no `Mcp-Session-Id`; `GET`→405; each POST self-contained. Headers: `Content-Type: application/json`, `Accept: application/json, text/event-stream`, `MCP-Protocol-Version: 2025-06-18`.

Load key first:
```bash
set -a; source .env; set +a
```

## Using the installed MCP server

Project scope in `.mcp.json` as `shodai`; header `Authorization: Bearer ${SHODAI_API_KEY}` (var *reference* — no secret in file). To load `mcp__shodai__*` tools:
- **Approve once/machine**: first `claude` launch → `⏸ Pending approval` → approve "shodai".
- **`SHODAI_API_KEY` in env at launch**: Claude Code expands `${...}` from process env, NOT `.env`. Launch `set -a; source .env; set +a && claude` (or export in shell profile). Missing → empty bearer → `401`.

Loaded → **prefer `mcp__shodai__*`** (`list_agreements`, `get_agreement_state`, `validate_agreement`, …) over raw helper. Still pass `environment: "testnet"`. Raw helper = fallback; Node scripts **required for client-side EIP-712 signing** (MCP returns typed-data, can't hold keys).

## Common commands

**One-off MCP call** — Python helper:
```bash
set -a; source .env; set +a
python3 - <<'PY'
import json, urllib.request, os
H={"Authorization":f"Bearer {os.environ['SHODAI_API_KEY']}","Content-Type":"application/json",
   "Accept":"application/json, text/event-stream","MCP-Protocol-Version":"2025-06-18"}
def call(method, params):
    body=json.dumps({"jsonrpc":"2.0","id":1,"method":method,"params":params}).encode()
    return json.loads(urllib.request.urlopen(urllib.request.Request(
        "https://developers.shodai.network/mcp", method="POST", headers=H, data=body)).read())
# discovery: tools/list, resources/list, prompts/list, resources/templates/list
# tool call: call("tools/call", {"name":"list_agreements","arguments":{"environment":"testnet"}})
print(json.dumps(call("tools/list", {}), indent=2))
PY
```
- Results at `result.content[0].text` (JSON string for tools; structured-error string when `result.isError`).
- Example "templates" = MCP **resources**, not files: `resources/read` `agreements://examples/simple-agreement.json` (MoU), `…/complex-agreement.json` (Service Retainer), `agreements://docs/author-agreement-json.md` (authoring guide).

**Validate** (structural; `agreements.write` scope):
```bash
# call("tools/call", {"name":"validate_agreement","arguments":{"environment":"testnet","agreement": <json>}})
```
Returns `participantVariableKeys`, `inputIds`, `stateIds`, `warnings`; iterate → `warnings: []`. **Permissive** — passes dangling state refs / unbound placeholders. Clean validate ≠ correct; `preflight_deployment` = heavier gate; runtime confirmed only by deploy + `submit_input`.

**Preflight** (deploy-readiness, no sig): `preflight_deployment` + `chainId`, `participants` (`[{variableKey, walletAddress}]`), `initValues` (non-participant init vars).

**Deploy** (two-step scripts):
```bash
node prepare_dump.mjs   # generates/loads .wallets.testnet.json, calls prepare_deployment_typed_data,
                        # writes prepare_result.json (the EIP-712 payload + minted docUri/documentId)
node deploy.mjs         # signs prepare_result.json with the buyer key (viem), splits sig, calls deploy_agreement
```
`viem` = only dep (`npm install`); `node` 22+ (built-in `fetch`).

**Operate/inspect**: `list_agreements`, `get_agreement`, `get_agreement_state`, `get_input_history` (read-scope); `prepare_input_typed_data` → `submit_input` to advance.

**Drive an input** — generalized driver `submit_input.mjs` (built this session):
```bash
node submit_input.mjs <role> <inputId> [--submit] [--values '<json>']
# role: buyer|seller|arbitrator  ·  dry-run (prepare+sign, no submit) unless --submit
# e.g. dispute path: buyer raiseDispute → arbitrator submitEvidence → arbitrator ruling
```
Default = DRY RUN (prepare+sign, stop). Has per-input `ALLOWED` signer guard + `DEMO_VALUES`; reads agreementId from `deploy_result.json` (or `AGREEMENT_ID` env). With `--submit` it submits then polls state. Input-permit subtlety: deadline generated once, reused across prepare+submit; `values` identical both calls (permit commits to them). Same EIP-712 mechanics as deploy but `primaryType: PermitInput`.

## Architecture: Shodai agreement

Single JSON (`escrow-pilot.json`), 4 sections:
- `metadata` — id / templateId (DIDs) / version / name / description.
- `variables` — typed. Participants `{type:"address", subtype:"participant"}`; long text `{type:"string", subtype:"longText"}`. **Only numeric = `uint256`** (base units, as strings). Issuer ref: `${variables.X.value}`.
- `content` — `{type:"md", data:"…md w/ ${variables.X}…"}`. Keep content+execution aligned (every prose var declared, & vice-versa).
- `execution`:
  - `states` — stateId → `{name, description}`.
  - `initialize` — `{initialState, data:{…}}`, binds init vars at deploy.
  - `inputs` — each `{type:"VerifiedCredentialEIP712", schema, displayName, data, issuer}`. `data` = inline defs (per-submission) or `${variables.X}` refs. `issuer` = single `${variables.X.value}` or array (multi-signer).
  - `transitions` — `[{from, to, conditions:[{type:"isValid", input:"<inputId>"}]}]`.

### Deployment = gasless EIP-712 permit
`prepare_deployment_typed_data` → `PermitAgreementWithActions` typed-data over `AgreementFactory` (domain version "1", `verifyingContract 0x26Ff3AdEC23fC5778f190371B1CcCadDa74e26c8`, Linea Sepolia). Deployer signs locally; **Shodai API relays tx + pays gas** (signers need no balance). `deploy_agreement` ← `signer`, `deadline`, split sig (`signatureV` 27/28, `signatureR`, `signatureS`). `submit_input` = same prepare→sign→submit via `prepare_input_typed_data`.

Valid sig:
- Sign **exact** `typedData` from `prepare`; on deploy **reuse same** `docUri`, `documentId`, `deadline`, `agreement`, `initValues`, `participants` — permit commits to their hashes (`docHash`, `initVarsHash`, `transitionsHash`, …). Fresh `prepare` → new `documentId`/`docHash` → invalidates prior sig.
- **viem**: strip `EIP712Domain` from `types` before `signTypedData` (viem derives domain separator). Split 65-byte sig: r=[0:32], s=[32:64], v=last byte (+27).

### Platform constraints (vs live server + `docs.shodai.network/llms-full.txt`, v0.1.0)
1. **Only `isValid(input)` transitions** — no time/deadline/timeout/automatic; state never changes w/o signed input. Model timeouts as signed actions; store deadlines as `dateTime` vars (display only, not enforced).
2. **No fund custody / no on-chain arithmetic** — engine doesn't hold ETH/ERC-20 or transfer value; records amounts + proof; no enforceable running balance.
3. **No built-in Kleros/arbitration** — arbitrator = participant role whose signed input drives resolution. (Per strategy: real integration = Kleros as the *pluggable arbiter* on a standardized escrow's resolver slot — ERC-8183 `evaluator` / x402r arbiter — NOT a Shodai-native arbitrator. Custody + conservation stay in that escrow contract.)

## Escrow pilot

`escrow-pilot.json` = Kleros Escrow V2 (scope: core path + single dispute, arbitrator-ruling-only):
- Roles: `buyerAddress` (sender), `sellerAddress` (receiver), `arbitratorAddress` ("verifier").
- States: `NO_DISPUTE → RESOLVED`; `NO_DISPUTE → DISPUTED → RESOLVED`.
- Inputs: `releasePayment` (buyer); `reimburse`/`executeAfterDeadline` (seller); `raiseDispute` (buyer|seller); `submitEvidence` (buyer|seller|arbitrator, `DISPUTED→DISPUTED` self-loop — **VERIFIED at runtime 2026-06-19**); `ruling` (arbitrator; `amountToBuyer`/`amountToSeller` split — partial apportionment only here).
- Payments token-agnostic (`price`+`tokenAddress`+symbol/decimals); proof `txHash`+`chainId`; amounts = attested facts. `tokenAddress` typed `string` (not `address`) → keeps ETH zero-address sentinel out of preflight `contributors`.

Deployed: id `e11d500e-b0e8-4740-a0c7-ff34f2d09b32`, on-chain `0xa70Ba6E8CaBc4cc61Ec2750D74D3A363dc1794B8`, Linea Sepolia (59141), **state `RESOLVED` (terminal — dispute path run; this instance is spent)**. Role keys in `.wallets.testnet.json` — all 3 match on-chain `participants` (verified). **Owner gotcha:** record-level `owner` field = API-key account `0x8955…0a74`; `onChain.owner` = buyer/deployer `0x3701…e171`. Not a mismatch — two different "owners". Don't re-investigate.

**Dispute path run (3 inputs, all MINED):** raiseDispute (buyer, blk 30301357) → submitEvidence (arbitrator, blk 30301360, self-loop) → ruling (arbitrator 400/600 split, blk 30301363) → RESOLVED. Tx hashes + full activity in `escrow-pilot-report.html` / `LESSONS.md`.

### Next session starts here
Pilot critical path is DONE + retrospective written (`LESSONS.md`). Options, pick w/ jb:
1. **Untested terminals** — redeploy fresh (`node prepare_dump.mjs && node deploy.mjs`), then run a happy-path input via `submit_input.mjs <role> <inputId> --submit`: `releasePayment` (buyer) / `reimburse` (seller) / `executeAfterDeadline` (seller), each `NO_DISPUTE→RESOLVED`.
2. **Strategy-aligned next** (more valuable): prototype Kleros-as-arbiter for a standardized escrow — map `escrow-pilot.json` roles onto ERC-8183 (client/provider/evaluator) or x402r (arbiter-agnostic slot); explore wiring `raiseDispute`/`ruling` to a real `IArbitrator` + verifying on-chain escrow tx via the `txHash` fields. See `LESSONS.md` §6.
3. Settlement sub-flow (`WaitingSettlement` propose/counter/accept) if a fuller V2 mirror is wanted.

## Conventions & gotchas

- `.env` (`SHODAI_API_KEY`) + `.wallets.testnet.json` (3 throwaway demo keypairs; buyer = deployer/owner) = secrets — gitignored; never commit. Dir not yet git repo → `.gitignore` inert until `git init`.
- `.mcp.json` safe to commit — stores `${SHODAI_API_KEY}` ref, not key.
- `prepare_result.json` / `deploy_result.json` = scratch outputs.
- **Artifacts built this session:** `submit_input.mjs` (input driver), `escrow-pilot.md` (human-readable agreement view), `escrow-pilot-report.html` (self-contained Shodai-app-style report: Overview/Document/State-Machine/Activity tabs, SVG state machine, Lineascan links — open in browser), `LESSONS.md` (pilot retrospective + coverage table vs real V2 + strategy/forward path).
- Deeper findings (constraints, pilot decisions, strategy, collaboration) in project memory `~/.claude/projects/.../memory/`, auto-load.
