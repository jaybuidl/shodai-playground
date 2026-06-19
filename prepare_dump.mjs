import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import fs from 'node:fs'

const KEY = process.env.SHODAI_API_KEY
const URL = 'https://developers.shodai.network/mcp'
const H = { 'Authorization': `Bearer ${KEY}`, 'Content-Type':'application/json', 'Accept':'application/json, text/event-stream', 'MCP-Protocol-Version':'2025-06-18' }

async function call(name, args){
  const r = await fetch(URL,{method:'POST',headers:H,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
  const j = await r.json()
  const res = j.result || {}
  const txt = res.content?.[0]?.text ?? ''
  let parsed; try{ parsed = JSON.parse(txt) }catch{ parsed = txt }
  return { isError: res.isError, data: parsed }
}

// generate (or reuse) 3 wallets
let wallets
const WF = '.wallets.testnet.json'
if (fs.existsSync(WF)) { wallets = JSON.parse(fs.readFileSync(WF)) }
else {
  const mk = () => { const pk = generatePrivateKey(); return { privateKey: pk, address: privateKeyToAccount(pk).address } }
  wallets = { buyer: mk(), seller: mk(), arbitrator: mk() }
  fs.writeFileSync(WF, JSON.stringify(wallets,null,2))
}
console.log('WALLETS:')
for (const k of ['buyer','seller','arbitrator']) console.log(' ', k, wallets[k].address)

const agreement = JSON.parse(fs.readFileSync('escrow-pilot.json'))
const deadline = Math.floor(Date.now()/1000) + 3600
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

const { isError, data } = await call('prepare_deployment_typed_data', {
  environment:'testnet', agreement, chainId:59141,
  signerAddress: wallets.buyer.address, deadline, participants, initValues
})
console.log('\nPREPARE isError:', isError)
console.log('TOP-LEVEL KEYS:', data && typeof data==='object' ? Object.keys(data) : data)
fs.writeFileSync('prepare_result.json', JSON.stringify(data,null,2))
console.log('\n--- full result written to prepare_result.json ---')
console.log(JSON.stringify(data,null,2).slice(0,2500))
