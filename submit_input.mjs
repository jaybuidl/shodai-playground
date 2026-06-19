// Generalized input driver for the deployed escrow-pilot agreement.
//   node submit_input.mjs <role> <inputId> [--submit] [--values '<json>']
// Default = DRY RUN: prepare_input_typed_data + sign, then STOP (no submit, no state change).
// Pass --submit to actually call submit_input and poll the resulting state.
//
// role     : buyer | seller | arbitrator   (selects key from .wallets.testnet.json)
// inputId  : releasePayment | reimburse | executeAfterDeadline | raiseDispute | submitEvidence | ruling
// --values : JSON object overriding the built-in DEMO_VALUES for that input
import { privateKeyToAccount } from 'viem/accounts'
import fs from 'node:fs'

const KEY = process.env.SHODAI_API_KEY
const URL = 'https://developers.shodai.network/mcp'
const H = { 'Authorization': `Bearer ${KEY}`, 'Content-Type':'application/json', 'Accept':'application/json, text/event-stream', 'MCP-Protocol-Version':'2025-06-18' }
async function call(name, args){
  const r = await fetch(URL,{method:'POST',headers:H,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
  const j = await r.json(); const res = j.result || {}
  const txt = res.content?.[0]?.text ?? ''
  let parsed; try{ parsed = JSON.parse(txt) }catch{ parsed = txt }
  return { isError: res.isError, data: parsed }
}

// ---- args ----
const [role, inputId] = process.argv.slice(2).filter(a => !a.startsWith('--'))
const SUBMIT = process.argv.includes('--submit')
const vi = process.argv.indexOf('--values')
const valuesOverride = vi !== -1 ? JSON.parse(process.argv[vi+1]) : null
if (!role || !inputId) { console.error('usage: node submit_input.mjs <role> <inputId> [--submit] [--values <json>]'); process.exit(1) }

// ---- which roles may sign which input (mirrors execution.inputs[].issuer) ----
const ALLOWED = {
  releasePayment:       ['buyer'],
  reimburse:            ['seller'],
  executeAfterDeadline: ['seller'],
  raiseDispute:         ['buyer','seller'],
  submitEvidence:       ['buyer','seller','arbitrator'],
  ruling:               ['arbitrator'],
}
if (!ALLOWED[inputId]) { console.error(`unknown inputId '${inputId}'. one of: ${Object.keys(ALLOWED).join(', ')}`); process.exit(1) }
if (!ALLOWED[inputId].includes(role)) { console.error(`role '${role}' may NOT sign '${inputId}'. allowed: ${ALLOWED[inputId].join(', ')}`); process.exit(1) }

// ---- demo values per input (uint256 fields as strings; price = 1e18 wei) ----
const DEMO_VALUES = {
  releasePayment:       { releaseAmount:'1000000000000000000', paymentTxHash:'0x'+'11'.repeat(32), paymentChainId:'59141' },
  reimburse:            { reimburseAmount:'1000000000000000000', reimburseTxHash:'0x'+'22'.repeat(32), reimburseChainId:'59141' },
  executeAfterDeadline: { claimAmount:'1000000000000000000', claimTxHash:'0x'+'33'.repeat(32), claimChainId:'59141' },
  raiseDispute:         { disputeReason:'Delivered logo does not match the agreed brief; source files missing.', evidenceURI:'ipfs://bafyDISPUTEevidenceCID' },
  submitEvidence:       { evidenceURI:'ipfs://bafyMOREevidenceCID', evidenceDescription:'Email thread showing the agreed brief and the rejected deliverable.' },
  ruling:               { amountToBuyer:'400000000000000000', amountToSeller:'600000000000000000', rulingJustificationURI:'ipfs://bafyRULINGreasoningCID' },
}
const values = valuesOverride ?? DEMO_VALUES[inputId]

// ---- context ----
const wallets = JSON.parse(fs.readFileSync('.wallets.testnet.json'))
const AGREEMENT_ID = process.env.AGREEMENT_ID
  ?? (fs.existsSync('deploy_result.json') ? JSON.parse(fs.readFileSync('deploy_result.json')).id : null)
if (!AGREEMENT_ID) { console.error('no AGREEMENT_ID (set env or provide deploy_result.json)'); process.exit(1) }

const account = privateKeyToAccount(wallets[role].privateKey)
const deadline = Math.floor(Date.now()/1000) + 3600  // reused across prepare + submit

console.log(`agreement ${AGREEMENT_ID}`)
console.log(`input '${inputId}' signed by ${role} (${account.address}), deadline ${deadline}`)
console.log('values:', JSON.stringify(values))

// ---- 1) prepare ----
const prep = await call('prepare_input_typed_data', {
  environment:'testnet', agreementId:AGREEMENT_ID, inputId, values,
  signerAddress: account.address, deadline,
})
if (prep.isError) { console.error('\nPREPARE FAILED:\n', typeof prep.data==='string'?prep.data:JSON.stringify(prep.data,null,2)); process.exit(1) }
const td = prep.data.typedData
if (!td) { console.error('\nno typedData in prepare result:\n', JSON.stringify(prep.data,null,2)); process.exit(1) }
console.log('\nprepared. primaryType:', td.primaryType, '| message.deadline:', td.message?.deadline)

// ---- 2) sign (strip EIP712Domain; split 65-byte sig) ----
const types = { ...td.types }; delete types.EIP712Domain
const signature = await account.signTypedData({ domain: td.domain, types, primaryType: td.primaryType, message: td.message })
const r = '0x'+signature.slice(2,66)
const s = '0x'+signature.slice(66,130)
let v = parseInt(signature.slice(130,132),16); if (v<27) v+=27
console.log(`signed -> v ${v} r ${r.slice(0,12)}… s ${s.slice(0,12)}…`)

// ---- 3) submit (only with --submit) ----
if (!SUBMIT) {
  console.log('\nDRY RUN — prepared + signed OK, stopping before submit_input.')
  console.log('Re-run with --submit to advance the live instance.')
  process.exit(0)
}
const out = await call('submit_input', {
  environment:'testnet', agreementId:AGREEMENT_ID, inputId, values,
  signer: account.address, deadline, signatureV:v, signatureR:r, signatureS:s,
})
console.log('\nSUBMIT isError:', out.isError)
console.log(typeof out.data==='string' ? out.data : JSON.stringify(out.data,null,2))
if (out.isError) process.exit(1)

const st = await call('get_agreement_state', { environment:'testnet', agreementId:AGREEMENT_ID })
console.log('\nstate now:', typeof st.data==='string' ? st.data : JSON.stringify(st.data))
