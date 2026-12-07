// AtomOne Autopilot signer - RUNS ON THE SIGNER VPS, on its own key, user, port and unit.
//
// Two jobs, both on behalf of AtomOne delegators who AUTHORISED this account (x/authz):
//  1. moves: MsgExec{MsgBeginRedelegate...} inside a StakeAuthorization REDELEGATE grant;
//  2. restake: MsgExec{MsgWithdrawDelegatorReward..., MsgDelegate...} - claim the
//     rewards and stake them all back onto the grant's allow-list. It never sends anything anywhere.
// The chain enforces every grant's allow-list, cap and expiry. On top, before signing a
// restake this service reads the chain itself and refuses unless the delegator's rewards
// are paid to the delegator's own address AND what it would stake is no more
// than the rewards pending on the validators it claims from - so it can never be used
// to stake a delegator's own liquid ATONE, whatever the keeper asks. It cannot
// grant. Fees are PHOTON from this account's own balance.
// Its own policy, whatever the keeper asks (audit 2026-09-30): a move goes only to a bonded,
// unjailed validator inside the keeper's window (below the largest fifth and above the bottom
// guard, apEdge) and only out of what the delegator holds at the source; a restake stakes only
// on a bonded, unjailed validator above the bottom guard; at most MAX_MOVES_DAY stake-moving messages per delegator a day, every broadcast
// counted whatever its code; 30 authenticated requests a minute; every grant the request needs
// read from the chain first and refused when missing or ending within GRANT_MIN_MS (red team
// 2026-10-01: a grant expiring in flight fails at delivery and this account pays the fee);
// a simulated gas ceiling and a timeout height on every transaction; and the treasury's day (operator, 2026-12-07):
// once the fees of everything broadcast in the last 24 hours, all delegators together, are over FEE_DAY_MAX, nothing
// more is signed until they drop back under it.
//
// Independent of the payout signer: a different mnemonic, secret, Linux user, unit and
// port. Neither process can read the other's credentials.
//
//   GET  /whoami          -> { address }                       (secret required)
//   POST /authz-exec      -> { txhash, height }                 (secret required)
//        { granter: "atone1...", memo?: "...",
//          moves: [ { src: "atonevaloper1...", dst: "atonevaloper1...", amount: "123456" } ] }
//   POST /authz-restake   -> { txhash, height, rewards }         (secret required)
//        { granter: "atone1...", memo?: "...",
//          claim: [ "atonevaloper1...", ... ],
//          stake: [ { validator: "atonevaloper1...", amount: "123456" } ],
//        }                                  (no send: a restake never sends anything anywhere)
//   node server.mjs --keygen   prints a fresh 24-word mnemonic and its address, stores nothing
//
// Secrets arrive as systemd credentials (LoadCredentialEncrypted), never as env:
//   $CREDENTIALS_DIRECTORY/autopilot_mnemonic, $CREDENTIALS_DIRECTORY/autopilot_secret
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { SigningStargateClient, GasPrice, QueryClient, calculateFee, setupAuthzExtension, setupDistributionExtension, setupSlashingExtension, setupStakingExtension } from "@cosmjs/stargate";
import { fromBech32, toHex } from "@cosmjs/encoding";
import { MsgBeginRedelegate, MsgDelegate } from "cosmjs-types/cosmos/staking/v1beta1/tx";
import { MsgWithdrawDelegatorReward } from "cosmjs-types/cosmos/distribution/v1beta1/tx";
import { MsgExec } from "cosmjs-types/cosmos/authz/v1beta1/tx";
import { TxBody } from "cosmjs-types/cosmos/tx/v1beta1/tx";

const PREFIX = "atone", CHAIN_ID = process.env.CHAIN_ID || "atomone-1";   // testnet: atomone-testnet-1
const GAS = process.env.ATOMONE_GAS_PRICE || "0.25uphoton";   // only when the chain's own price cannot be read
// (2026-10-09) the chain prices gas itself (x/dynamicfee, 0.01 uphoton at its floor) and every node takes that price, so a
// fixed 0.25 paid 25 times what was needed. Each transaction now pays the live price times GAS_HEAD, room for the price
// to rise while it waits for a block. (audit 2026-12-06) 2 became 1.25: the price sat at the 0.01 floor for every one of
// 4,195 transactions in 30 days (blocks near 0.1% full; it rises only past 50%), and a price that outruns the headroom
// only refuses the transaction (the ante fails before any fee is taken) and the keeper tries again
const GAS_HEAD = +(process.env.ATOMONE_GAS_HEADROOM || 1.25);
// (audit 2026-10-13) the live price times the headroom is CAPPED at the old fixed price: x/dynamicfee can climb
// 1.5x per congested block, and a runaway (or a wrong answer from a fallback RPC) must cost at most what the
// fixed-price days did, never the treasury. 0.25 uphoton/gas caps a 30M-gas transaction at 7.5 PHOTON.
const GAS_CAP = +(process.env.ATOMONE_GAS_PRICE_CAP || parseFloat(GAS) || 0.25);
const RPCS = (process.env.ATOMONE_RPC || "https://atomone-rpc.gatadao.com,https://atomone-rpc.polkachu.com").split(",").map(s => s.trim()).filter(Boolean);
const BIND = process.env.BIND || "10.9.0.2", PORT = +(process.env.PORT || 8788);
const MAX_MOVES = +(process.env.MAX_MOVES || 60);              // messages in one request (one transaction); 60 moves ~ 20M gas of the block's 100M
const MAX_MOVES_DAY = +(process.env.MAX_MOVES_DAY || 60);      // per delegator in any 24 hours; MUST match keeper.py (operator, 2026-10-01)
const MAX_GAS = +(process.env.ATOMONE_MAX_GAS || 30_000_000);   // after GAS_MARGIN; 7 redelegations used 2.4M
// the gas limit is the simulation times GAS_MARGIN, and the whole limit is paid. (audit 2026-12-06) 1.4 became 1.25:
// 7,561 transactions used at most 1.065 times their simulation (p99.9 1.055); running out of gas is the costly
// failure (the fee is paid and nothing happens), so the margin stays well above that
const GAS_MARGIN = 1.25;
// (operator, 2026-12-07) the treasury's day: the fee of every transaction this account broadcasts, whatever its code,
// all delegators together. The transaction that crosses the line has gone, so a day can end up to one transaction
// over; keeper.py TREASURY_DAY holds at the same line first, this is the line no bug there can pass
const FEE_DAY_MAX = +(process.env.ATOMONE_FEE_DAY_MAX || 20_000_000);   // uphoton: 20 PHOTON in any 24 hours
if (!Number.isFinite(FEE_DAY_MAX) || FEE_DAY_MAX <= 0) {
  // (ops review 2026-12-07) the line meant to hold when everything else is wrong: a value that is not a number would
  // switch it off without a word (spent > NaN is never true), so the signer does not start
  console.error("autopilot-signer: ATOMONE_FEE_DAY_MAX must be a number of uphoton above zero, not " + JSON.stringify(process.env.ATOMONE_FEE_DAY_MAX));
  process.exit(78);
}
const TIMEOUT_BLOCKS = 100;                                       // a tx not in a block by then can never land
const REDEL_URL = "/cosmos.staking.v1beta1.MsgBeginRedelegate", DELEG_URL = "/cosmos.staking.v1beta1.MsgDelegate",
  WDRAW_URL = "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward";

if (process.argv.includes("--keygen")) {
  const w = await DirectSecp256k1HdWallet.generate(24, { prefix: PREFIX });
  const [a] = await w.getAccounts();
  console.log("mnemonic: " + w.mnemonic);
  console.log("address:  " + a.address);
  process.exit(0);
}

function cred(name) {
  const dir = process.env.CREDENTIALS_DIRECTORY;
  if (!dir) throw new Error("no CREDENTIALS_DIRECTORY - run under the unit");
  return fs.readFileSync(path.join(dir, name), "utf8").trim();
}
const MNEMONIC = cred("autopilot_mnemonic"), SECRET = cred("autopilot_secret");
if (!MNEMONIC || !SECRET) { console.error("autopilot-signer: missing credential"); process.exit(78); }
const SECRET_B = Buffer.from(SECRET);
// constant-time compare (audit 2026-09-30): the length check first, timingSafeEqual needs equal lengths
function authorised(h) {
  if (typeof h !== "string") return false;
  const b = Buffer.from(h);
  return b.length === SECRET_B.length && crypto.timingSafeEqual(b, SECRET_B);
}

async function connectFirst(rpcs, make) {
  let last;
  for (const rpc of rpcs) { try { return await make(rpc); } catch (e) { last = e; console.error("autopilot-signer: rpc " + rpc + " failed: " + (e.message || e)); } }
  throw last || new Error("no rpc");
}
let clientPromise = null;
async function getClient() {
  if (!clientPromise) {
    clientPromise = (async () => {
      const wallet = await DirectSecp256k1HdWallet.fromMnemonic(MNEMONIC, { prefix: PREFIX });
      const [account] = await wallet.getAccounts();
      const client = await connectFirst(RPCS, rpc => SigningStargateClient.connectWithSigner(rpc, guarded(wallet), { gasPrice: GasPrice.fromString(GAS) }));
      const id = await client.getChainId();
      if (id !== CHAIN_ID) throw new Error("wrong chain " + id);
      const query = QueryClient.withExtensions(client.forceGetCometClient(), setupAuthzExtension, setupDistributionExtension, setupSlashingExtension, setupStakingExtension);
      return { client, sender: account.address, query };
    })().catch(e => { clientPromise = null; throw e; });
  }
  return clientPromise;
}

// one signer, one sequence: requests are executed strictly one after another
let chain = Promise.resolve();
function serial(fn) { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }

const isAcc = s => typeof s === "string" && /^atone1[02-9ac-hj-np-z]{38}$/.test(s);
const isVal = s => typeof s === "string" && /^atonevaloper1[02-9ac-hj-np-z]{38}$/.test(s);
const isAmt = s => /^[1-9]\d{0,17}$/.test(String(s));

// ---- policy: pure functions, no I/O (audit 2026-09-30) ----
// top() and EDGE MUST match keeper.py's top() and EDGE: the keeper plans inside this
// window and the signer refuses anything outside it
const EDGE = 3;   // the bottom guard when the returning list cannot be read (moves and restakes alike)
// the shelf rise (operator, 2026-10-01): the largest fifth never take stake - ranks 21 to n-3 of 100 (it was a fixed 20,
// which on testnet's 44 left nothing to do)
const top = n => Math.floor(n / 5);
const DAY_MS = 86_400_000, RATE_MAX = 30, RATE_MS = 60_000;
// the bonded set, largest first (a stable sort: ties keep the chain's order, as the keeper's does)
function rankSet(validators) {
  const out = validators.filter(v => v.status === 3 || v.status === "BOND_STATUS_BONDED")
    .map(v => ({ op: v.operatorAddress, tokens: BigInt(v.tokens), jailed: !!v.jailed }));
  return out.sort((a, b) => (a.tokens > b.tokens ? -1 : a.tokens < b.tokens ? 1 : 0));
}
// keeper.py ap_edge() (operator, 2026-11-03): Autopilot may use every slot down to the last, less one for each validator
// that left the set within the unbonding period and holds more than that slot (it would push the last one out on its
// return). back: those validators' stakes, largest first; unreadable = the old fixed EDGE (fail closed)
function apEdge(ranked, back) {
  if (!back) return EDGE;
  let e = 0;
  for (const t of back) if (e < ranked.length && t > ranked[ranked.length - 1 - e].tokens) e++;
  return e;
}
// a move's destination: bonded, not jailed, 0-based index from top(n) to n-1-apEdge (ranks 21 to 100 less the guard)
function checkMoves(ranked, moves, back) {
  const n = ranked.length, idx = new Map(ranked.map((v, i) => [v.op, i]));
  const lo = top(n), hi = n - 1 - apEdge(ranked, back);
  for (const m of moves) {
    const i = idx.get(m.dst);
    if (i === undefined) return "destination " + m.dst + " is not bonded";
    if (ranked[i].jailed) return "destination " + m.dst + " is jailed";
    if (i < lo || i > hi) return `destination ${m.dst} is rank ${i + 1} of ${n}, outside ranks ${lo + 1} to ${hi + 1}`;
  }
  return null;
}
// a restake's validator: bonded, not jailed, above the same bottom guard as a move (operator, 2026-11-04: Restake follows
// the wallet's stake down to the last slot, less one slot for each returning validator; unreadable = the last 3)
function checkStake(ranked, stake, back) {
  const n = ranked.length, idx = new Map(ranked.map((v, i) => [v.op, i])), hi = n - 1 - apEdge(ranked, back);
  for (const s of stake) {
    const i = idx.get(s.validator);
    if (i === undefined) return "validator " + s.validator + " is not bonded";
    if (ranked[i].jailed) return "validator " + s.validator + " is jailed";
    if (i > hi) return `validator ${s.validator} is rank ${i + 1} of ${n}, below rank ${hi + 1}`;
  }
  return null;
}
// what each source gives in this request, in uatone
function sumBySrc(moves) {
  const out = new Map();
  for (const m of moves) out.set(m.src, (out.get(m.src) || 0n) + BigInt(m.amount));
  return out;
}
// the per-delegator day: one timestamp per stake-moving message signed (redelegations and delegations, both
// endpoints; reward claims move nothing and are not counted). Room is what the last 24 hours leave of MAX_MOVES_DAY
function capHeld(log, granter, now) {
  const kept = (log.get(granter) || []).filter(t => t > now - DAY_MS);
  if (kept.length) log.set(granter, kept); else log.delete(granter);
  return kept.length;
}
function capRecord(log, granter, count, now) {
  const l = log.get(granter) || [];
  for (let i = 0; i < count; i++) l.push(now);
  log.set(granter, l);
  daySave(log, now);
}
// the per-delegator day survives a restart (2026-10-01; it lived in memory only, so a restart reset every wallet's
// 60): kept in systemd's StateDirectory as day.json, written atomically after every signed request and read back at
// start. With no StateDirectory it stays in memory, and says so once
const DAY_FILE = process.env.STATE_DIRECTORY ? path.join(process.env.STATE_DIRECTORY.split(":")[0], "day.json") : null;
function daySave(log, now) {
  if (!DAY_FILE) return;
  const out = {};
  for (const [g, l] of log) { const kept = l.filter(t => t > now - DAY_MS); if (kept.length) out[g] = kept; }
  try { fs.writeFileSync(DAY_FILE + ".tmp", JSON.stringify(out), { mode: 0o600 }); fs.renameSync(DAY_FILE + ".tmp", DAY_FILE); }
  catch (e) { console.error("autopilot-signer: could not keep the day log: " + e.message); }
}
function dayLoad(log, now) {
  if (!DAY_FILE) { console.log("autopilot-signer: no StateDirectory - the per-delegator day is kept in memory only"); return; }
  let d = {};
  try { d = JSON.parse(fs.readFileSync(DAY_FILE, "utf8")); }
  catch (e) { if (e.code !== "ENOENT") console.error("autopilot-signer: day log unreadable, starting empty: " + e.message); return; }
  let n = 0;
  for (const [g, l] of Object.entries(d)) {
    if (!isAcc(g) || !Array.isArray(l)) continue;
    const kept = l.filter(t => Number.isFinite(t) && t > now - DAY_MS && t <= now + 60_000);
    if (kept.length) { log.set(g, kept); n += kept.length; }
  }
  console.log(`autopilot-signer: day log read, ${n} messages in the last 24 hours across ${log.size} delegators`);
}
// the treasury's day: [ms, uphoton] for every broadcast, oldest first, kept beside day.json as fees.json (written
// after every broadcast, read back at start, so a restart does not reset it)
const FEE_FILE = DAY_FILE ? path.join(path.dirname(DAY_FILE), "fees.json") : null;
function feeHeld(log, now) {
  while (log.length && log[0][0] <= now - DAY_MS) log.shift();
  return log.reduce((a, x) => a + x[1], 0);
}
function feeOpens(log, now) {   // when the window is back under FEE_DAY_MAX
  let left = feeHeld(log, now), at = now;
  for (const [t, f] of log) { if (left <= FEE_DAY_MAX) break; left -= f; at = t + DAY_MS; }
  return at;
}
function feeWrite(log, now) {
  if (!FEE_FILE) return;
  try { fs.writeFileSync(FEE_FILE + ".tmp", JSON.stringify(log.filter(x => x[0] > now - DAY_MS)), { mode: 0o600 }); fs.renameSync(FEE_FILE + ".tmp", FEE_FILE); }
  catch (e) { console.error("autopilot-signer: could not keep the fee log: " + e.message); }
}
function feeRecord(log, uphoton, now) { log.push([now, uphoton]); feeWrite(log, now); }
function feeLoad(log, now) {
  if (!FEE_FILE) { console.log("autopilot-signer: no StateDirectory - the treasury's day is kept in memory only, a restart clears it"); return; }
  let d = null;
  try { d = JSON.parse(fs.readFileSync(FEE_FILE, "utf8")); }
  catch (e) { if (e.code === "ENOENT") return; console.error("autopilot-signer: fee log unreadable: " + e.message); }
  if (!Array.isArray(d) || !d.every(x => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[1] >= 0)) {
    // (ops review 2026-12-07) fail closed: the file is the signer's only memory of the treasury's day, so one that cannot
    // be read counts as the whole line spent now. The bad file is kept aside and the full day written in its place, so a
    // restart does not push the opening later; it opens by itself in 24 hours, or at once when fees.json is deleted
    try { fs.renameSync(FEE_FILE, FEE_FILE + ".bad-" + now); } catch (e) { console.error("autopilot-signer: could not set the bad fee log aside: " + e.message); }
    log.push([now, FEE_DAY_MAX + 1]); feeWrite(log, now);
    console.error(`autopilot-signer: the treasury's day counts as full until ${new Date(now + DAY_MS).toISOString()} (delete ${FEE_FILE} and restart to open it sooner)`);
    return;
  }
  for (const x of d) if (x[0] > now - DAY_MS) log.push([Math.min(x[0], now), x[1]]);   // one from the future (the clock went back) counts from now
  log.sort((a, b) => a[0] - b[0]);
  console.log(`autopilot-signer: fee log read, ${(feeHeld(log, now) / 1e6).toFixed(4)} PHOTON in the last 24 hours (at most ${FEE_DAY_MAX / 1e6})`);
}
// every caller together: at most RATE_MAX requests in any RATE_MS
function rateTake(stamps, now) {
  while (stamps.length && stamps[0] <= now - RATE_MS) stamps.shift();
  if (stamps.length >= RATE_MAX) return false;
  stamps.push(now); return true;
}
// (red team 2026-10-01) the grants a request needs, as read from the chain: found is { typeUrl: expiry ms | null (no
// end) | undefined (no grant) }. Missing, or ending within GRANT_MIN_MS of now -> the refusal, else null
const GRANT_MIN_MS = 3_600_000;
function grantProblem(found, need, now) {
  for (const t of need) {
    // the chain's own words, so the keeper settles and holds the wallet instead of retrying
    if (found[t] === undefined) return "authorization not found: no grant for " + t.split(".").pop();
    if (found[t] !== null && found[t] - now < GRANT_MIN_MS) return "authorization expired: the grant for " + t.split(".").pop() + " ends within an hour";
  }
  return null;
}
// a memo: none means the fallback; a string of at most 64 characters with no control characters, else refused
function memoOf(memo, fallback) {
  if (memo === undefined || memo === null || memo === "") return { memo: fallback };
  if (typeof memo !== "string" || memo.length > 64 || /[\u0000-\u001f\u007f-\u009f]/.test(memo)) return { error: "bad memo" };
  return { memo };
}
// what this key will sign, whatever a request - or a later edit of this file - asks (2026-10-29, after Binance's
// largest hot wallet was emptied by one message its own key signed). The wallet is wrapped: right before each
// signature the transaction is decoded and refused unless it is exactly ONE MsgExec with this account as grantee,
// holding only redelegations, delegations and reward claims in uatone, all for ONE delegator who is not this account,
// and no extension options. A send, a grant, a vote, anything for this account's own funds: no signature exists.
const EXEC_URL = "/cosmos.authz.v1beta1.MsgExec";
function signPolicy(bodyBytes, signer) {
  const body = TxBody.decode(bodyBytes);
  if (body.extensionOptions.length || body.nonCriticalExtensionOptions.length) return "extension options are not signed";
  if (body.messages.length !== 1 || body.messages[0].typeUrl !== EXEC_URL) return "only one MsgExec is signed, got " + body.messages.map(m => m.typeUrl).join(", ");
  const ex = MsgExec.decode(body.messages[0].value);
  if (ex.grantee !== signer) return "an exec for another grantee";
  if (!ex.msgs.length) return "an empty exec";
  let who = null;
  for (const m of ex.msgs) {
    let d, coin = null;
    if (m.typeUrl === REDEL_URL) { const v = MsgBeginRedelegate.decode(m.value); d = v.delegatorAddress; coin = v.amount; }
    else if (m.typeUrl === DELEG_URL) { const v = MsgDelegate.decode(m.value); d = v.delegatorAddress; coin = v.amount; }
    else if (m.typeUrl === WDRAW_URL) d = MsgWithdrawDelegatorReward.decode(m.value).delegatorAddress;
    else return "message type " + m.typeUrl;
    if (coin && coin.denom !== "uatone") return "a stake in " + coin.denom;
    if (d === signer) return "a message for this account's own funds";
    if (who && d !== who) return "messages for more than one delegator";
    who = d;
  }
  return null;
}
function guarded(wallet) {
  return {
    getAccounts: () => wallet.getAccounts(),
    async signDirect(address, doc) {
      const why = signPolicy(doc.bodyBytes, address);
      if (why) { console.error("autopilot-signer: REFUSED TO SIGN: " + why); throw new Error("signing policy: " + why); }
      return wallet.signDirect(address, doc);
    },
  };
}
// ---- end policy ----

// a validator's consensus address as hex: sha256 of its ed25519 key, first 20 bytes (the Any holds PubKey{key})
function consHex(v) {
  const val = v.consensusPubkey?.value; if (!val || val[0] !== 0x0a) return "";
  return crypto.createHash("sha256").update(Buffer.from(val.slice(2, 2 + val[1]))).digest("hex").slice(0, 40);
}
// the bonded set from this signer's own RPC, read at most once a minute (and again after every tx it signs)
const SET_TTL_MS = 60_000;
let setCache = { at: 0, ranked: null };
async function bondedSet(query) {
  if (setCache.ranked && Date.now() - setCache.at < SET_TTL_MS) return setCache.ranked;
  const all = []; let key, pages = 0;
  do {
    const r = await query.staking.validators("BOND_STATUS_BONDED", key);
    all.push(...(r.validators || [])); key = r.pagination?.nextKey;
    if (++pages > 50) throw new Error("bonded set: too many pages");
  } while (key && key.length);
  const ranked = rankSet(all);
  if (!ranked.length) throw new Error("bonded set is empty");
  // the validators that can come back: left the set within the unbonding period (jailed or dropped)
  let back = null;
  try {
    const un = []; let k2, p2 = 0;
    do {
      const r = await query.staking.validators("BOND_STATUS_UNBONDING", k2);
      un.push(...(r.validators || [])); k2 = r.pagination?.nextKey;
      if (++p2 > 50) throw new Error("unbonding set: too many pages");
    } while (k2 && k2.length);
    // a tombstoned validator never returns (operator, 2026-11-03); signing infos unreadable = all count (the safe side)
    let tomb = new Set();
    try {
      let k3, p3 = 0;
      do {
        const r = await query.slashing.signingInfos(k3);
        for (const i of r.info || []) if (i.tombstoned) tomb.add(toHex(fromBech32(i.address).data));
        k3 = r.pagination?.nextKey; if (++p3 > 50) throw new Error("signing infos: too many pages");
      } while (k3 && k3.length);
    } catch (e) { tomb = new Set(); console.error("signing infos unreadable, tombstoned counted as returning:", e.message); }
    back = un.filter(v => !tomb.has(consHex(v))).map(v => BigInt(v.tokens)).sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
  } catch (e) { console.error("unbonding set unreadable, last " + EDGE + " slots refused:", e.message); }
  ranked.back = back;
  setCache = { at: Date.now(), ranked };
  return ranked;
}
// the delegator's stake at one validator, in uatone (0 when there is none)
async function delegated(query, delegator, validator) {
  try {
    const r = await query.staking.delegation(delegator, validator);
    const b = r.delegationResponse?.balance;
    return b && b.denom === "uatone" ? BigInt(b.amount) : 0n;
  } catch (e) {
    if (/not found/i.test(String(e.message || e))) return 0n;
    throw e;
  }
}
const capLog = new Map(), rateLog = [], feeLog = [];
dayLoad(capLog, Date.now());
feeLoad(feeLog, Date.now());
// the grants granter -> this signer for each message type: its expiry in ms, null with none, undefined when there is
// no grant (the chain answers "not found" for a missing or expired one); any other error is thrown (a 500, no tx)
async function grantsFor(query, granter, grantee, types) {
  const found = {};
  for (const t of types) {
    try {
      const r = await query.authz.grants(granter, grantee, t);
      const g = (r.grants || [])[0];
      if (!g) { found[t] = undefined; continue; }
      const e = g.expiration;
      found[t] = e ? Number(e.seconds) * 1000 + Math.floor(Number(e.nanos || 0) / 1e6) : null;
    } catch (e) {
      if (/not found/i.test(String(e.message || e))) { found[t] = undefined; continue; }
      throw e;
    }
  }
  return found;
}

// simulate, refuse over the gas ceiling, then sign with a timeout height; the day's count is kept for every broadcast,
// whatever its code (red team 2026-10-01: a tx that lands and fails is paid for too), and one sent and not yet seen
function pbField(buf, num) {   // the first length-delimited field `num` of a protobuf message (all a DecCoin needs)
  let i = 0;
  const varint = () => { let v = 0, s = 0, b; do { b = buf[i++]; v += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return v; };
  while (i < buf.length) {
    const k = varint(), f = Math.floor(k / 8), w = k & 7;
    if (w === 2) { const n = varint(); if (f === num) return buf.subarray(i, i + n); i += n; }
    else if (w === 0) varint(); else throw new Error("unexpected wire type " + w);
  }
  return null;
}
async function gasPrice(client) {
  try {
    const d = new TextEncoder().encode("uphoton");
    const r = await client.forceGetCometClient().abciQuery({ path: "/cosmos.dynamicfee.v1.Query/GasPrice", data: Uint8Array.from([0x0a, d.length, ...d]) });
    if (r.code) throw new Error("query code " + r.code);
    const coin = pbField(r.value, 1), amt = coin && pbField(coin, 2);
    const p = amt ? Number(new TextDecoder().decode(amt)) / 1e18 : 0;   // a LegacyDec travels as an integer of 18 decimals
    if (!(p > 0)) throw new Error("no price");
    return GasPrice.fromString(Math.min(p * GAS_HEAD, GAS_CAP).toFixed(9) + "uphoton");
  } catch (e) {
    console.log("autopilot-signer: chain gas price unreadable (" + (e.message || e) + "), paying " + GAS);
    return GasPrice.fromString(GAS);
  }
}

async function signChecked(client, sender, granter, msgs, memo, moving) {
  // the treasury's day first: past it nothing is simulated or signed (keeper.py reads "treasury fee limit" and "opens")
  const spent = feeHeld(feeLog, Date.now());
  if (spent > FEE_DAY_MAX) return { refused: `treasury fee limit: ${(spent / 1e6).toFixed(4)} PHOTON in 24 hours, over ${FEE_DAY_MAX / 1e6}; opens ${new Date(feeOpens(feeLog, Date.now())).toISOString().slice(0, 19)}Z` };
  const gas = await client.simulate(sender, msgs, memo);
  const limit = Math.ceil(gas * GAS_MARGIN);
  if (limit > MAX_GAS) return { refused: `gas ${limit} is more than the ceiling ${MAX_GAS}` };
  const height = await client.getHeight();
  const fee = calculateFee(limit, await gasPrice(client)), cost = Number(fee.amount[0].amount);
  try {
    const result = await client.signAndBroadcast(sender, msgs, fee, memo, BigInt(height + TIMEOUT_BLOCKS));
    capRecord(capLog, granter, moving, Date.now()); feeRecord(feeLog, cost, Date.now());
    if (result.code === 0) setCache.at = 0;
    return { result };
  } catch (e) {
    if (e && e.txId) { capRecord(capLog, granter, moving, Date.now()); feeRecord(feeLog, cost, Date.now()); setCache.at = 0; }
    throw e;
  }
}

function readBody(req) { return new Promise((res, rej) => { let d = ""; req.on("data", c => { d += c; if (d.length > 65536) { rej(new Error("body too large")); req.destroy(); } }); req.on("end", () => res(d)); req.on("error", rej); }); }

const server = http.createServer(async (req, res) => {
  res.setHeader("content-type", "application/json");
  const send = (code, obj) => { res.writeHead(code); res.end(JSON.stringify(obj)); };
  // (red team 2026-10-01) the secret first: an unauthenticated caller gets 401 and never spends the bucket the keeper needs
  if (!authorised(req.headers["x-gata-secret"])) return send(401, { error: "unauthorized" });
  if (!rateTake(rateLog, Date.now())) return send(429, { error: "rate limit: at most " + RATE_MAX + " requests a minute" });
  try {
    if (req.method === "GET" && req.url === "/whoami") { const { sender } = await getClient(); return send(200, { address: sender, chain_id: CHAIN_ID }); }
    if (req.method === "POST" && req.url === "/authz-restake") return await restake(JSON.parse(await readBody(req)), send);
    if (req.method !== "POST" || req.url !== "/authz-exec") return send(404, { error: "not found" });
    const body = JSON.parse(await readBody(req));
    const { granter, moves } = body;
    if (!isAcc(granter)) return send(400, { error: "bad granter" });
    if (!Array.isArray(moves) || !moves.length || moves.length > MAX_MOVES) return send(400, { error: "bad moves" });
    for (const m of moves) {
      if (!m || !isVal(m.src) || !isVal(m.dst) || m.src === m.dst || !isAmt(m.amount)) return send(400, { error: "bad move" });
    }
    const memo = memoOf(body.memo, "GATA AtomOne Autopilot");
    if (memo.error) return send(400, { error: memo.error });
    const { client, sender, query } = await getClient();
    // the policy, the day's count and the signature in one turn of the queue: two requests cannot both pass the cap
    const out = await serial(async () => {
      if (capHeld(capLog, granter, Date.now()) + moves.length > MAX_MOVES_DAY) return { code: 400, err: "daily move limit (" + MAX_MOVES_DAY + ") reached" };
      const gp = grantProblem(await grantsFor(query, granter, sender, [REDEL_URL]), [REDEL_URL], Date.now());
      if (gp) return { code: 409, err: gp };
      const rk = await bondedSet(query), bad = checkMoves(rk, moves, rk.back);
      if (bad) return { code: 400, err: bad };
      for (const [src, amt] of sumBySrc(moves)) {
        const has = await delegated(query, granter, src);
        if (has < amt) return { code: 400, err: `not enough delegation at ${src}: ${has} uatone, ${amt} asked` };
      }
      const inner = moves.map(m => ({
        typeUrl: "/cosmos.staking.v1beta1.MsgBeginRedelegate",
        value: MsgBeginRedelegate.encode({ delegatorAddress: granter, validatorSrcAddress: m.src, validatorDstAddress: m.dst, amount: { denom: "uatone", amount: String(m.amount) } }).finish(),
      }));
      const exec = { typeUrl: "/cosmos.authz.v1beta1.MsgExec", value: { grantee: sender, msgs: inner } };
      const r = await signChecked(client, sender, granter, [exec], memo.memo, moves.length);
      return r.refused ? { code: 400, err: r.refused } : r;
    });
    if (out.err) { console.log(`autopilot-signer: exec granter=${granter} refused: ${out.err}`); return send(out.code, { error: out.err }); }
    const result = out.result;
    const total = moves.reduce((a, m) => a + Number(m.amount), 0);
    console.log(`autopilot-signer: exec granter=${granter} moves=${moves.length} uatone=${total} code=${result.code} hash=${result.transactionHash} height=${result.height}`);
    if (result.code !== 0) return send(502, { error: "rejected", code: result.code, raw_log: result.rawLog, txhash: result.transactionHash });
    return send(200, { txhash: result.transactionHash, height: result.height, gas_used: result.gasUsed?.toString?.() });
  } catch (e) {
    console.error("autopilot-signer: " + (e.message || e));
    return send(500, { error: String(e.message || e) });
  }
});
// the rewards pending for one delegation, in whole uatone (the chain keeps 18 decimals)
async function pending(query, delegator, validator) {
  const r = await query.distribution.delegationRewards(delegator, validator);
  let t = 0n;
  for (const c of r.rewards || []) if (c.denom === "uatone") t += BigInt(c.amount) / 10n ** 18n;
  return t;
}
async function restake(body, send) {
  const { granter, claim, stake } = body;
  // a restake never sends: every claimed reward is staked back, GATA takes no share
  if (body.send != null) return send(400, { error: "a restake never sends" });
  const out = 0n;
  if (!isAcc(granter)) return send(400, { error: "bad granter" });
  if (!Array.isArray(claim) || !claim.length || claim.length > MAX_MOVES || !claim.every(isVal) || new Set(claim).size !== claim.length) return send(400, { error: "bad claim" });
  if (!Array.isArray(stake) || stake.length > MAX_MOVES || !stake.every(s => s && isVal(s.validator) && isAmt(s.amount))) return send(400, { error: "bad stake" });
  const memo = memoOf(body.memo, "GATA AtomOne Restake");
  if (memo.error) return send(400, { error: memo.error });
  const { client, sender, query } = await getClient();
  const res = await serial(async () => {
    if (capHeld(capLog, granter, Date.now()) + stake.length > MAX_MOVES_DAY) return { code: 400, err: "daily move limit (" + MAX_MOVES_DAY + ") reached" };
    const need = stake.length ? [WDRAW_URL, DELEG_URL] : [WDRAW_URL];
    const gp = grantProblem(await grantsFor(query, granter, sender, need), need, Date.now());
    if (gp) return { code: 409, err: gp };
    const rk = await bondedSet(query), bad = checkStake(rk, stake, rk.back);
    if (bad) return { code: 400, err: bad };
    // rewards must come back to the delegator: otherwise the claim lands elsewhere and a
    // stake of 'the same amount' would be the delegator's own liquid ATONE
    const wa = await query.distribution.delegatorWithdrawAddress(granter);
    if (wa.withdrawAddress !== granter) return { code: 409, err: "rewards are paid to another address" };
    let rewards = 0n;
    for (const v of claim) rewards += await pending(query, granter, v);
    const staked = stake.reduce((a, s) => a + BigInt(s.amount), 0n);
    if (staked + out > rewards) return { code: 409, err: "more than the rewards pending", rewards };
    if (staked + out === 0n) return { code: 400, err: "nothing to do" };
    const inner = claim.map(v => ({ typeUrl: "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward",
      value: MsgWithdrawDelegatorReward.encode({ delegatorAddress: granter, validatorAddress: v }).finish() }))
      .concat(stake.map(s => ({ typeUrl: "/cosmos.staking.v1beta1.MsgDelegate",
        value: MsgDelegate.encode({ delegatorAddress: granter, validatorAddress: s.validator, amount: { denom: "uatone", amount: String(s.amount) } }).finish() })))
    const exec = { typeUrl: "/cosmos.authz.v1beta1.MsgExec", value: { grantee: sender, msgs: inner } };
    const r = await signChecked(client, sender, granter, [exec], memo.memo, stake.length);
    return r.refused ? { code: 400, err: r.refused } : { ...r, rewards, staked };
  });
  if (res.err) {
    console.log(`autopilot-signer: restake granter=${granter} refused: ${res.err}`);
    return send(res.code, res.rewards !== undefined ? { error: res.err, rewards: res.rewards.toString() } : { error: res.err });
  }
  const { result, rewards, staked } = res;
  console.log(`autopilot-signer: restake granter=${granter} claim=${claim.length} rewards=${rewards} staked=${staked} sent=${out} code=${result.code} hash=${result.transactionHash} height=${result.height}`);
  if (result.code !== 0) return send(502, { error: "rejected", code: result.code, raw_log: result.rawLog, txhash: result.transactionHash });
  return send(200, { txhash: result.transactionHash, height: result.height, rewards: rewards.toString(), gas_used: result.gasUsed?.toString?.() });
}

getClient().then(({ sender }) => console.log("autopilot-signer: signing as " + sender)).catch(e => console.error("autopilot-signer: " + (e.message || e)));
server.listen(PORT, BIND, () => console.log(`autopilot-signer: listening on ${BIND}:${PORT}`));
