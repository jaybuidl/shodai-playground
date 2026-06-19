# Kleros Escrow Pilot — Logo design package

> **Status:** 🟢 Deployed · State: `NO_DISPUTE`  
> Deployed 2026-06-19 on Linea Sepolia (chain 59141)

---

## Parties

| Role | Name | Wallet |
|------|------|--------|
| **Buyer** (sender) | Acme Buyer Ltd | `0x3701b0e7c55f0dd151353b9594cf5da247cbe171` |
| **Seller** (receiver) | Bob's Design Studio | `0xab1dcedfdfefaed70a7bdce7ab20b5c70da4b2bd` |
| **Arbitrator** | *(Kleros pilot)* | `0xd8efb9a823b6ea54c01390dfdb3dfff71bacee4e` |

---

## Transaction

| Field | Value |
|-------|-------|
| **Subject** | Design and deliver a brand logo plus source files |
| **Price** | **1 ETH** (1 000 000 000 000 000 000 wei) |
| **Token** | ETH — native asset |
| **Delivery deadline** | 2026-07-31 23:59:59 UTC |
| **Deliverables & acceptance** | Seller delivers final logo plus source files; Buyer releases on acceptance within 5 days |

---

## On-chain references

| Field | Value |
|-------|-------|
| Agreement ID | `e11d500e-b0e8-4740-a0c7-ff34f2d09b32` |
| Contract address | `0xa70Ba6E8CaBc4cc61Ec2750D74D3A363dc1794B8` |
| Document URI | `https://test-api.shodai.network/v0/agreements/documents/1f11dfac-0969-4860-81bf-235a4c0bb2b9` |
| Doc hash | `0x70050fd2ce1d77dce4cf212645568052f9dd3ce6896b9852b69fc067e2dfde8a` |

---

## Lifecycle

```
                    ┌─────────────────────────────────────────┐
                    ▼                                         │
  ┌─────────────────────┐   raiseDispute      ┌─────────────────────┐
  │    NO_DISPUTE  🟢   │ ──────────────────▶ │    DISPUTED   🟡    │
  │   (current state)   │   buyer or seller   │                     │
  └─────────────────────┘                     └─────────────────────┘
           │                                           │
           │ releasePayment (buyer)             ruling (arbitrator)
           │ reimburse (seller)                 submitEvidence (→ self-loop)
           │ executeAfterDeadline (seller)             │
           ▼                                           ▼
  ┌─────────────────────────────────────────────────────────────────┐
  │                        RESOLVED   ✅  (terminal)                │
  └─────────────────────────────────────────────────────────────────┘
```

---

## Available inputs

### From `NO_DISPUTE`

| Input | Who can sign | Effect | Required fields |
|-------|-------------|--------|-----------------|
| `releasePayment` | Buyer | → RESOLVED | `releaseAmount`, `paymentTxHash`, `paymentChainId` |
| `reimburse` | Seller | → RESOLVED | `reimburseAmount`, `reimburseTxHash`, `reimburseChainId` |
| `executeAfterDeadline` | Seller | → RESOLVED | `claimAmount`, `claimTxHash`, `claimChainId` |
| `raiseDispute` | Buyer **or** Seller | → DISPUTED | `disputeReason`, `evidenceURI` |

### From `DISPUTED`

| Input | Who can sign | Effect | Required fields |
|-------|-------------|--------|-----------------|
| `submitEvidence` | Buyer, Seller, **or** Arbitrator | → DISPUTED (self-loop) | `evidenceURI`, `evidenceDescription` |
| `ruling` | Arbitrator | → RESOLVED | `amountToBuyer`, `amountToSeller`, `rulingJustificationURI` |

---

## How to submit an input

The driver script handles the full prepare → sign → submit cycle:

```bash
# Dry-run only (no state change)
node submit_input.mjs <role> <inputId>

# Actually submit
node submit_input.mjs <role> <inputId> --submit

# Override demo values
node submit_input.mjs <role> <inputId> --submit --values '{"disputeReason":"...", "evidenceURI":"ipfs://..."}'
```

**Recommended dispute path:**
```bash
node submit_input.mjs buyer      raiseDispute   --submit   # NO_DISPUTE → DISPUTED
node submit_input.mjs arbitrator submitEvidence --submit   # DISPUTED   → DISPUTED (tests self-loop)
node submit_input.mjs arbitrator ruling         --submit   # DISPUTED   → RESOLVED
```

> ⚠️ This is the only deployed instance. Once it reaches `RESOLVED`, redeploy to test again.

---

## Agreement text (rendered)

# ESCROW AGREEMENT

**Title:** Logo design package

**BUYER (Sender):** Acme Buyer Ltd — `0x3701b0e7c55f0dd151353b9594cf5da247cbe171`

**SELLER (Receiver):** Bob's Design Studio — `0xab1dcedfdfefaed70a7bdce7ab20b5c70da4b2bd`

**ARBITRATOR:** `0xd8efb9a823b6ea54c01390dfdb3dfff71bacee4e`

### 1. Subject
Design and deliver a brand logo plus source files.

### 2. Deliverables & Acceptance
Seller delivers final logo plus source files; Buyer releases on acceptance within 5 days.

### 3. Price
The escrowed amount is **1 ETH** (1 000 000 000 000 000 000 base units, token contract `0x0000000000000000000000000000000000000000`, 18 decimals). Funds are transferred and held outside this agreement; this document records amounts, on-chain payment proofs, and the arbitrator's ruling. It does not itself custody funds.

### 4. Deadline
The delivery deadline is **2026-07-31 23:59:59 UTC**. If no dispute has been raised, on or after this deadline the Seller may execute the transaction and claim the escrowed amount.

### 5. Resolution
5.1 The Buyer may release payment to the Seller at any time before a dispute is raised.  
5.2 The Seller may reimburse the Buyer, in whole, at any time before a dispute is raised.  
5.3 On or after the Deadline, absent a dispute, the Seller may execute the transaction and claim the escrowed amount.

### 6. Dispute Resolution
6.1 Before the transaction is resolved, either the Buyer or the Seller may raise a dispute, providing a reason and supporting evidence.  
6.2 While a dispute is open, the Buyer, the Seller, and the Arbitrator may each submit additional evidence.  
6.3 The Arbitrator resolves the dispute by issuing a binding ruling that apportions the escrowed amount between the Buyer and the Seller. The parties agree to honour the ruling off-chain.

### 7. Signatures
By signing the inputs to this agreement, each party confirms that it has read, understood, and agrees to be bound by these terms.
