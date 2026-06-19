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

const wallets   = JSON.parse(fs.readFileSync('.wallets.testnet.json'))
const agreement = JSON.parse(fs.readFileSync('escrow-pilot.json'))
const prep      = JSON.parse(fs.readFileSync('prepare_result.json'))

const buyer = privateKeyToAccount(wallets.buyer.privateKey)

// sign the EXACT typedData prepare returned (viem requires EIP712Domain stripped from types)
const td = prep.typedData
const types = { ...td.types }; delete types.EIP712Domain
const signature = await buyer.signTypedData({ domain: td.domain, types, primaryType: td.primaryType, message: td.message })
const r = '0x'+signature.slice(2,66)
const s = '0x'+signature.slice(66,130)
let v = parseInt(signature.slice(130,132),16); if (v<27) v+=27
console.log('signed by', buyer.address, '-> v', v)

// must reuse the SAME deployment params that prepare hashed
const participants = [
  { variableKey:'buyerAddress', walletAddress: wallets.buyer.address },
  { variableKey:'sellerAddress', walletAddress: wallets.seller.address },
  { variableKey:'arbitratorAddress', walletAddress: wallets.arbitrator.address },
]
const initValues = {
  buyerName:'Acme Buyer Ltd', sellerName:"Bob's Design Studio",
  transactionTitle:'Logo design package',
  transactionDescription:'Design and deliver a brand logo plus source files.',
  deliverablesTerms:'Seller delivers final logo plus source files; Buyer releases on acceptance within 5 days.',
  price:'1000000000000000000', tokenAddress:'0x0000000000000000000000000000000000000000',
  tokenSymbol:'ETH', tokenDecimals:'18', deadline:'2026-07-31T23:59:59Z'
}

const { isError, data } = await call('deploy_agreement', {
  environment:'testnet', agreement,
  displayName:'Kleros Escrow Pilot — Logo design package',
  chainId:59141, participants, initValues,
  docUri: prep.docUri, documentId: prep.documentId,
  signer: buyer.address, deadline: prep.deadline,
  signatureV: v, signatureR: r, signatureS: s,
})
console.log('\nDEPLOY isError:', isError)
console.log(typeof data==='string' ? data : JSON.stringify(data,null,2))
if (!isError && typeof data==='object') fs.writeFileSync('deploy_result.json', JSON.stringify(data,null,2))
