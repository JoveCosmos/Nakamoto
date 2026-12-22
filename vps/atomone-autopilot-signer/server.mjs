// AtomOne Autopilot signer - RUNS ON THE SIGNER VPS, on its own key, user, port and unit.
//
// Two jobs, both on behalf of AtomOne delegators who AUTHORISED this account (x/authz):
//  1. moves: MsgExec{MsgBeginRedelegate...} inside a StakeAuthorization REDELEGATE grant;
//  2. restake: MsgExec{MsgWithdrawDelegatorReward..., MsgDelegate...} - claim the
//     rewards and stake them all back onto the grant's allow-list. It never sends anything anywhere.
// The chain enforces every grant's allow-list, cap and expiry. On top, before signing a
// restake this service reads the chain and refuses unless the delegator's rewards are paid
// to the delegator's own address AND what it would stake is no more than the rewards
// pending on the validators it claims from, so the keeper cannot have it stake a
// delegator's own liquid ATONE. It cannot grant. Fees are PHOTON from this account's own balance.
// What it reads counts only when two nodes run by different operators say the same at the same
// block (audit 2026-12-22): our own public RPC is on the keeper's box, the machine this signer
// guards against, so that box alone cannot make it sign. Two operators lying together still could.
// Its own policy, whatever the keeper asks (audit 2026-09-30): a move goes only to a bonded,
// unjailed validator inside the keeper's window (below the largest fifth and above the bottom
// guard, apEdge) and only out of what the delegator holds at the source; a restake stakes only
// on a bonded, unjailed validator above the bottom guard; at most MAX_MOVES_DAY stake-moving messages per delegator a day, every
// signature counted, on disk before it is made; 30 authenticated requests a minute; every grant the request needs
// read from the chain first and refused when missing or ending within GRANT_MIN_MS (red team
// 2026-10-01: a grant expiring in flight fails at delivery and this account pays the fee);
// a simulated gas ceiling and a timeout height on every transaction; and the treasury's day (operator, 2026-12-07):
// once the fees of everything signed in the last 24 hours, all delegators together, are over FEE_DAY_MAX, nothing
// more is signed until they drop back under it.
//
// Independent of the payout signer: a different mnemonic, secret, Linux user, unit and
// port. Neither process can read the other's credentials.
//
//   GET  /whoami          -> { address, chain_id, height, nodes }   (secret required; 503 when no two nodes agree)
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
import { SigningStargateClient, GasPrice, QueryClient, accountFromAny, calculateFee, setupAuthExtension, setupAuthzExtension, setupDistributionExtension, setupSlashingExtension, setupStakingExtension } from "@cosmjs/stargate";
import { Comet1Client, Comet38Client, HttpClient } from "@cosmjs/tendermint-rpc";
import { fromBech32, toHex } from "@cosmjs/encoding";
import { MsgBeginRedelegate, MsgDelegate } from "cosmjs-types/cosmos/staking/v1beta1/tx";
import { MsgWithdrawDelegatorReward } from "cosmjs-types/cosmos/distribution/v1beta1/tx";
import { MsgExec } from "cosmjs-types/cosmos/authz/v1beta1/tx";
import { TxBody, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";

const log = s => console.log("autopilot-signer: " + s), logErr = s => console.error("autopilot-signer: " + s);
const die = why => { logErr(why); process.exit(78); };
// a number from signer.env, or its default when it is not set. (ops review 2026-12-07, all of them since the audit of
// 2026-12-22) A limit that is not a number switches itself off without a word (60 > NaN is never true), so anything but
// plain digits, or a value under the least that makes sense, stops the signer at start and says which one
function setting(name, fallback, least = 1, whole = true) {
  const text = process.env[name];
  if (!text) return fallback;
  if (!(whole ? /^\d{1,15}$/ : /^\d{1,9}(\.\d{1,18})?$/).test(text) || !(Number(text) >= least)) {
    die(`${name} must be a plain ${whole ? "whole " : ""}number of at least ${least}, not ${JSON.stringify(text)}. Not starting.`);
  }
  return Number(text);
}

const PREFIX = "atone", CHAIN_ID = process.env.CHAIN_ID || "atomone-1";   // testnet: atomone-testnet-1
const GAS = process.env.ATOMONE_GAS_PRICE || "0.25uphoton";   // the old fixed price: now only the cap's default (GAS_CAP)
if (!/^\d{1,9}(\.\d{1,18})?uphoton$/.test(GAS) || parseFloat(GAS) < 0.01) die("ATOMONE_GAS_PRICE must read like 0.25uphoton, at least 0.01, not " + JSON.stringify(GAS) + ". Not starting.");
// (2026-10-09) the chain prices gas itself (x/dynamicfee, 0.01 uphoton at its floor) and every node takes that price, so a
// fixed 0.25 paid 25 times what was needed. Each transaction now pays the live price times GAS_HEAD, room for the price
// to rise while it waits for a block. (audit 2026-12-06) 2 became 1.25: the price sat at the 0.01 floor for every one of
// 4,195 transactions in 30 days (blocks near 0.1% full; it rises only past 50%), and a price that outruns the headroom
// only refuses the transaction (the ante fails before any fee is taken) and the keeper tries again
const GAS_HEAD = setting("ATOMONE_GAS_HEADROOM", 1.25, 1, false);
// (audit 2026-10-13) the live price times the headroom is CAPPED at the old fixed price: x/dynamicfee can climb
// 1.5x per congested block, and a runaway must cost at most what the fixed-price days did, never the treasury. 0.25
// uphoton/gas caps a 30M-gas transaction at 7.5 PHOTON. Under the chain's floor, 0.01, every transaction is refused
const GAS_CAP = setting("ATOMONE_GAS_PRICE_CAP", parseFloat(GAS), 0.01, false);
// our own node first (the first broadcast goes there), then nodes run by others: see "the nodes" below
const RPCS = (process.env.ATOMONE_RPC || "https://atomone-rpc.gatadao.com,https://atomone-rpc.allinbits.com,https://atomone-rpc.publicnode.com").split(",").map(s => s.trim()).filter(Boolean);
const BIND = process.env.BIND || "10.9.0.2", PORT = setting("PORT", 8788);
const MAX_MOVES = setting("MAX_MOVES", 60);              // messages in one request (one transaction); 60 moves ~ 20M gas of the block's 100M
const MAX_MOVES_DAY = setting("MAX_MOVES_DAY", 60);      // per delegator in any 24 hours; MUST match keeper.py (operator, 2026-10-01)
const MAX_GAS = setting("ATOMONE_MAX_GAS", 30_000_000);   // after GAS_MARGIN; 7 redelegations used 2.4M
// the gas limit is the simulation times GAS_MARGIN, and the whole limit is paid. (audit 2026-12-06) 1.4 became 1.25:
// 7,561 transactions used at most 1.065 times their simulation (p99.9 1.055); running out of gas is the costly
// failure (the fee is paid and nothing happens), so the margin stays well above that
const GAS_MARGIN = 1.25;
// (operator, 2026-12-07) the treasury's day: the fee of every transaction this account signs, whatever becomes of it,
// all delegators together. The transaction that crosses the line has gone, so a day can end up to one transaction
// over; keeper.py TREASURY_DAY holds at the same line first, this is the line no bug there can pass
const FEE_DAY_MAX = setting("ATOMONE_FEE_DAY_MAX", 20_000_000);   // uphoton: 20 PHOTON in any 24 hours
const TIMEOUT_BLOCKS = 100;                                       // a tx not in a block by then can never land
// the clock of one request, all inside the 120 s keeper.py waits for an answer: a signature only within SIGN_MS of the
// request's arrival (a slow node or a long queue: refused, nothing signed), and an answer by ANSWER_MS whatever happens
const RPC_MS = 8_000, SIGN_MS = 45_000, LAND_MS = 60_000, ANSWER_MS = 112_000, POLL_MS = 3_000;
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

const sleep = ms => new Promise(done => setTimeout(done, ms));

// ---- the nodes (audit 2026-12-22) ----
// Our own public RPC is on the app box, the machine this signer guards against, so all our names together count as one
// operator, "ours", and its word alone signs nothing: a fact counts when QUORUM operators say the same. One node down or
// lying: the other two carry on. Two down, or two that differ with the third down: refused, nothing signed.
// An address without a domain name, or one without https, proves nothing about who answers: it counts as ours.
const HEIGHT_TOL = 5;   // blocks (about 30 s) two nodes may stand apart and still count as together
const MAINNET = CHAIN_ID === "atomone-1";
function operatorOf(url) {
  const u = new URL(url), h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || !/\.[a-z][a-z0-9-]*$/.test(h) || /(^|\.)(gatadao\.com|gatahub\.zone)$/.test(h)) return "ours";
  return h.split(".").slice(-2).join(".");
}
let NODES = [];
try { NODES = RPCS.map(url => ({ url, host: new URL(url).host, op: operatorOf(url), comet: null })); }
catch { die("ATOMONE_RPC holds something that is not an address: " + RPCS.join(", ")); }
const OPERATORS = new Set(NODES.map(n => n.op)), INDEPENDENT = [...OPERATORS].filter(o => o !== "ours");
if (!NODES.length || (MAINNET && INDEPENDENT.length < 2)) {
  die(`ATOMONE_RPC needs at least two https nodes run by two different operators other than us, it has ${INDEPENDENT.length}`
    + ` (${INDEPENDENT.join(", ") || "none"}). Add them to the ATOMONE_RPC line of signer.env. Not starting.`);
}
// a testnet key moves nothing of value: there one node is enough when only one is listed
const QUORUM = MAINNET ? 2 : Math.min(2, OPERATORS.size);
// the count of every signature has to be on disk before it is made (see keep), so mainnet does not run without a place for it
if (MAINNET && !process.env.STATE_DIRECTORY) die("no StateDirectory: the day's counts could not be kept across a restart. Not starting.");

let WALLET, SENDER, OFFLINE;
try {
  WALLET = await DirectSecp256k1HdWallet.fromMnemonic(MNEMONIC, { prefix: PREFIX });
  SENDER = (await WALLET.getAccounts())[0].address;
  OFFLINE = await SigningStargateClient.offline(guarded(WALLET));   // signs only: it is told the sequence and never asks a node
} catch { die("the mnemonic credential does not make a wallet"); }

// the chain's own error, and any error a node gave itself, as opposed to no answer at all
const chainSaid = e => /^Query failed with \(/.test(String(e?.message || e)), answered = e => /^(Query failed|\{|Bad status)/.test(String(e?.message || e));
const reason = e => String(e?.cause?.code || e?.message || e).slice(0, 160);
async function ask(n, fn) {
  try {
    if (!n.comet) {
      const rpc = new HttpClient(n.url, RPC_MS), c = Comet38Client.create(rpc), { nodeInfo } = await c.status();
      if (nodeInfo.network !== CHAIN_ID) throw new Error("wrong chain " + nodeInfo.network);
      n.comet = nodeInfo.version.startsWith("1.") ? Comet1Client.create(rpc) : c;
    }
    return await fn(n.comet);
  } catch (e) { if (!answered(e)) n.comet = null; throw e; }   // no answer: met afresh next time
}
// where each node stands: { op, height, host } or { op, why, host }. Once two operators stand together the rest get
// 300 ms, unless every answer is wanted (the line at start)
async function askHeights(every = false) {
  const seen = [];
  await new Promise(done => {
    let left = NODES.length;
    for (const n of NODES) ask(n, c => c.abciInfo())
      .then(r => { seen.push({ op: n.op, host: n.host, height: r.lastBlockHeight || 0 }); if (!every && commonHeight(seen, QUORUM)) setTimeout(done, 300); },
        e => { seen.push({ op: n.op, host: n.host, why: reason(e) }); })
      .finally(() => { if (!--left) done(); });
  });
  return seen.slice();
}
const standing = seen => NODES.map(n => {
  const s = seen.find(x => x.host === n.host);
  return n.host + " " + (!s ? "no answer yet" : s.height || "no answer (" + s.why + ")");
}).join(", ");
// one request's view of the chain: v.height is the block every fact is read at. It is never before this signer's own
// last transaction, nor before the block our own node stood at (the keeper planned on it a moment ago: read earlier, the
// rewards it stakes would look short), and always one an independent node has reached, which bounds the timeout height.
// Both waits only save a refusal, so they end after CATCHUP_MS, whatever one node claims: this account's sequence is read
// at the same block, so a signature made on facts older than its last transaction is one the chain does not take
const CATCHUP_MS = 15_000;
let landedAt = 0;
const view = () => ({ from: Date.now(), height: 0, ok: new Set() });
// every wait on the nodes before a signature goes through here: the answer, or the refusal once the request's time to
// sign is over (ops review 2026-12-22: a list sent slowly and without a last page held the queue for 162 s)
const late = v => Date.now() > v.from + SIGN_MS;
const tooSlow = what => new Error(`rpc: too slow, ${what} not read in time, nothing signed`);
function inTime(v, what, answer) {
  let t;
  const over = new Promise((_, no) => { t = setTimeout(() => no(tooSlow(what)), Math.max(0, v.from + SIGN_MS - Date.now())); });
  return Promise.race([answer, over]).finally(() => clearTimeout(t));
}
const pin = (v, least) => inTime(v, "the height", standAt(v, least));
async function standAt(v, least = 0) {
  const t0 = Date.now();
  let own = 0;   // where our own node stood when it first answered, not where it has got to since
  for (let round = 1; ; round++) {
    const seen = await askHeights(), h = commonHeight(seen, QUORUM);
    own ||= seen.find(x => x.op === "ours")?.height || 0;
    const want = Math.max(landedAt, least, own - h <= HEIGHT_TOL ? own : 0);
    if (h && (h >= want || Date.now() > t0 + CATCHUP_MS)) { if (h < landedAt) landedAt = 0; v.height = h; return; }
    if (late(v)) throw tooSlow("the height");
    if (!h && round >= 3) throw new Error(`rpc: no ${QUORUM} nodes stand together: ` + standing(seen));
    await sleep(h ? 400 : 1000);
  }
}
// one fact at v.height, asked of every node: the answer QUORUM operators give, as soon as they have given it. State at a
// height is the same on every node, so honest answers are equal to the letter; anything else is refused. Past the
// request's time nothing more is asked, so a list without a last page ends there too
const agree = (v, what, read) => inTime(v, what, askAll(v, what, read));
function askAll(v, what, read) {
  return new Promise((resolve, reject) => {
    const said = new Map(), notes = [];
    let left = NODES.length, done = false;
    for (const n of NODES) (async () => {
      const get = () => ask(n, c => read(QueryClient.withExtensions({ abciQuery: p => late(v) ? Promise.reject(tooSlow(what)) : c.abciQuery({ ...p, height: v.height }) },
        setupAuthExtension, setupAuthzExtension, setupDistributionExtension, setupSlashingExtension, setupStakingExtension)));
      try {
        // a second try for a hiccup, or for a node one block behind
        const value = await get().catch(async () => { await sleep(700); return get(); });
        const key = JSON.stringify(value, (k, x) => typeof x === "bigint" ? String(x) : x), ops = said.get(key) || new Set();
        said.set(key, ops.add(n.op)); v.ok.add(n); notes.push(n.host + " answered");
        if (said.size > 1) logErr(`the nodes differ on ${what} at block ${v.height}, last from ${n.host}`);
        if (!done && ops.size >= QUORUM) { done = true; resolve(value); }
      } catch (e) { notes.push(`${n.host} no answer (${reason(e)})`); }
      if (!--left && !done) reject(new Error(`rpc: no ${QUORUM} nodes agree on ${what} at block ${v.height}: ` + notes.join(", ")));
    })();
  });
}
// every page of a list query
async function pages(get, pick) {
  const out = []; let key, n = 0;
  do {
    const r = await get(key);
    out.push(...(pick(r) || [])); key = r.pagination?.nextKey;
    if (++n > 50) throw new Error("a list of over 50 pages");
  } while (key && key.length);
  return out;
}

// one signer, one sequence: requests are executed strictly one after another
let chain = Promise.resolve();
function serial(fn) { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }

const isAcc = s => typeof s === "string" && /^atone1[02-9ac-hj-np-z]{38}$/.test(s);
const isVal = s => typeof s === "string" && /^atonevaloper1[02-9ac-hj-np-z]{38}$/.test(s);
const isAmt = s => /^[1-9]\d{0,17}$/.test(String(s));

// ---- policy: pure functions, no I/O (audit 2026-09-30) ----
// the newest block two operators' nodes stand together at: of the highest two within HEIGHT_TOL of each other, the lower.
// One node far ahead or far behind the others is left out; 0 when no two stand together
function commonHeight(seen, quorum) {
  const s = seen.filter(x => x.height).sort((a, b) => b.height - a.height);
  if (quorum === 1) return s[0]?.height || 0;
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) if (s[i].op !== s[j].op && s[i].height - s[j].height <= HEIGHT_TOL) return s[j].height;
  return 0;
}
// top() and apEdge() MUST match keeper.py's top() and ap_edge(): the keeper plans inside this
// window and the signer refuses anything outside it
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
// return). back: those validators' stakes, largest first (no two nodes agree on them = the request is refused before this)
function apEdge(ranked, back) {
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
// the wallet's stake down to the last slot, less one slot for each returning validator)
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
// ---- the two counts (audit 2026-12-22): every signature is counted, on disk, BEFORE it is made, and never taken back.
// The answer to a broadcast can be lost, can be a lie, or a restart can come while it is waited for: a count that
// depended on it forgot transactions that landed. One the chain refuses costs its place in the day although no fee was
// paid: 6 against some 9,850 that landed up to 2026-12-22, all on one day when the treasury ran empty
const DAY_FILE = process.env.STATE_DIRECTORY ? path.join(process.env.STATE_DIRECTORY.split(":")[0], "day.json") : null;
const FEE_FILE = DAY_FILE ? path.join(path.dirname(DAY_FILE), "fees.json") : null;
if (!DAY_FILE) log("no StateDirectory - the day's counts are kept in memory only, a restart clears them");
// on the disk itself (fsync), not only in the kernel's memory, or it throws and the caller signs nothing
function keep(file, data) {
  if (!file) return;
  const sync = (f, flag, text) => {
    const fd = fs.openSync(f, flag, 0o600);
    try { if (text) fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  };
  sync(file + ".tmp", "w", JSON.stringify(data));
  fs.renameSync(file + ".tmp", file);
  sync(path.dirname(file), "r");
}
// a count file read back at start: its rows, null when there is none yet. One that cannot be read is kept aside and
// counts as a full day from now (full), written in its place so a restart does not push the opening later; it opens by
// itself in 24 hours, or at once when the file is deleted and the signer restarted (ops review 2026-12-07)
function readBack(file, good, full, now) {
  let d;
  try { d = JSON.parse(fs.readFileSync(file, "utf8")); if (good(d)) return d; logErr(file + " does not hold what it should"); }
  catch (e) { if (e.code === "ENOENT") return null; logErr(`${file} unreadable: ${e.message}`); }
  try { fs.renameSync(file, file + ".bad-" + now); keep(file, full); } catch (e) { logErr(`could not set ${file} aside: ${e.message}`); }
  logErr(`the day counts as full until ${new Date(now + DAY_MS).toISOString()} (delete ${file} and restart to open it sooner)`);
  return full;
}
const isTime = t => Number.isFinite(t) && t >= 0;
// the per-delegator day: one timestamp per stake-moving message signed (redelegations and delegations, both
// endpoints; reward claims move nothing and are not counted). Room is what the last 24 hours leave of MAX_MOVES_DAY.
// "*" stands for every delegator: a day.json that could not be read
const heldBy = (day, g, now) => (day.get(g) || []).filter(t => t > now - DAY_MS);
const capHeld = (day, granter, now) => heldBy(day, "*", now).length ? MAX_MOVES_DAY : heldBy(day, granter, now).length;
function capRecord(day, granter, count, now) {
  const mine = heldBy(day, granter, now).concat(Array(count).fill(now)), all = {};
  for (const g of day.keys()) { const kept = heldBy(day, g, now); if (kept.length) all[g] = kept; else day.delete(g); }
  if (mine.length) all[granter] = mine;
  keep(DAY_FILE, all); if (mine.length) day.set(granter, mine);
}
const isDay = d => d && typeof d === "object" && !Array.isArray(d)
  && Object.entries(d).every(([g, l]) => (isAcc(g) || g === "*") && Array.isArray(l) && l.every(isTime));
function dayLoad(day, now) {
  const d = DAY_FILE && readBack(DAY_FILE, isDay, { "*": [now] }, now);
  if (!d) return;
  for (const [g, l] of Object.entries(d)) {
    const kept = l.filter(t => t > now - DAY_MS).map(t => Math.min(t, now));   // one from the future (the clock went back) counts from now
    if (kept.length) day.set(g, kept);
  }
  log(`day log read, ${[...day.values()].reduce((a, l) => a + l.length, 0)} messages in the last 24 hours across ${day.size} delegators`);
}
// the treasury's day: [ms, uphoton] for every signature, oldest first
function feeHeld(fees, now) {
  while (fees.length && fees[0][0] <= now - DAY_MS) fees.shift();
  return fees.reduce((a, x) => a + x[1], 0);
}
function feeOpens(fees, now) {   // when the window is back under FEE_DAY_MAX
  let left = feeHeld(fees, now), at = now;
  for (const [t, f] of fees) { if (left <= FEE_DAY_MAX) break; left -= f; at = t + DAY_MS; }
  return at;
}
function feeRecord(fees, uphoton, now) {
  keep(FEE_FILE, fees.filter(x => x[0] > now - DAY_MS).concat([[now, uphoton]]));
  fees.push([now, uphoton]);
}
const isFees = d => Array.isArray(d) && d.every(r => Array.isArray(r) && isTime(r[0]) && isTime(r[1]));
function feeLoad(fees, now) {
  const d = FEE_FILE && readBack(FEE_FILE, isFees, [[now, FEE_DAY_MAX + 1]], now);
  if (!d) return;
  for (const x of d) if (x[0] > now - DAY_MS) fees.push([Math.min(x[0], now), x[1]]);   // one from the future counts from now
  fees.sort((a, b) => a[0] - b[0]);
  log(`fee log read, ${(feeHeld(fees, now) / 1e6).toFixed(4)} PHOTON in the last 24 hours (at most ${FEE_DAY_MAX / 1e6})`);
}
// every caller together: at most RATE_MAX requests in any RATE_MS
function rateTake(stamps, now) {
  while (stamps.length && stamps[0] <= now - RATE_MS) stamps.shift();
  if (stamps.length >= RATE_MAX) return false;
  stamps.push(now); return true;
}
// (red team 2026-10-01) the grants a request needs, as read from the chain: found is { typeUrl: expiry ms | null (no
// end) | "none" (no grant) }. Missing, or ending within GRANT_MIN_MS of now -> the refusal, else null
const GRANT_MIN_MS = 3_600_000;
function grantProblem(found, need, now) {
  for (const t of need) {
    // the chain's own words, so the keeper settles and holds the wallet instead of retrying
    if (found[t] === undefined || found[t] === "none") return "authorization not found: no grant for " + t.split(".").pop();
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
// the bonded set, read at most once a minute (and again after every tx it signs), with the stakes of the validators that
// can come back (.back): out of the set within the unbonding period, jailed or dropped. A tombstoned one never returns
// (operator, 2026-11-03)
const SET_TTL_MS = 60_000;
let setCache = { at: 0, ranked: null };
async function bondedSet(v) {
  if (setCache.ranked && Date.now() - setCache.at < SET_TTL_MS) return setCache.ranked;
  const list = (q, status) => pages(k => q.staking.validators(status, k), r => r.validators);
  const ranked = await agree(v, "the bonded set", async q => rankSet(await list(q, "BOND_STATUS_BONDED")));
  if (!ranked.length) throw new Error("bonded set is empty");
  const out = await agree(v, "the unbonding set", async q => (await list(q, "BOND_STATUS_UNBONDING")).map(x => ({ cons: consHex(x), tokens: BigInt(x.tokens) })));
  // 90, bech32's own limit: without it this library refuses every address (audit 2026-12-22, the rule never worked)
  const tomb = !out.length ? [] : await agree(v, "the tombstoned list", async q => (await pages(k => q.slashing.signingInfos(k), r => r.info))
    .filter(i => i.tombstoned).map(i => toHex(fromBech32(i.address, 90).data)));
  ranked.back = out.filter(x => !tomb.includes(x.cons)).map(x => x.tokens).sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
  setCache = { at: Date.now(), ranked };
  return ranked;
}
const capLog = new Map(), rateLog = [], feeLog = [];
dayLoad(capLog, Date.now());
feeLoad(feeLog, Date.now());
// the delegator's stake at each validator, in uatone: { validator: "amount" }
const stakeOf = async (q, delegator) => Object.fromEntries((await pages(k => q.staking.delegatorDelegations(delegator, k), r => r.delegationResponses))
  .filter(d => d.balance?.denom === "uatone").map(d => [d.delegation.validatorAddress, d.balance.amount]));
// the delegator's pending rewards at each validator, in whole uatone (the chain keeps 18 decimals): { validator: "amount" }
const rewardsOf = async (q, delegator) => Object.fromEntries(((await q.distribution.delegationTotalRewards(delegator)).rewards || [])
  .map(r => [r.validatorAddress, String((r.reward || []).filter(c => c.denom === "uatone").reduce((a, c) => a + BigInt(c.amount) / 10n ** 18n, 0n))]));
// the grants granter -> this signer for each message type: its expiry in ms, null with none, "none" when there is no
// grant (the chain answers "not found" for a missing or expired one); any other error is no answer
async function grantsFor(q, granter, types) {
  const found = {};
  for (const t of types) {
    try {
      const g = ((await q.authz.grants(granter, SENDER, t)).grants || [])[0], e = g?.expiration;
      found[t] = !g ? "none" : e ? Number(e.seconds) * 1000 + Math.floor(Number(e.nanos || 0) / 1e6) : null;
    } catch (e) { if (!/not found/i.test(String(e.message || e))) throw e; found[t] = "none"; }
  }
  return found;
}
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
// the chain's live price of gas, as the integer of 18 decimals a LegacyDec travels as
async function chainPrice(q) {
  const d = new TextEncoder().encode("uphoton");
  const r = await q.queryAbci("/cosmos.dynamicfee.v1.Query/GasPrice", Uint8Array.from([0x0a, d.length, ...d]));
  const coin = pbField(r.value, 1), amt = coin && pbField(coin, 2), p = amt ? new TextDecoder().decode(amt) : "";
  if (!(Number(p) > 0)) throw new Error("no gas price");
  return p;
}
// the gas a transaction would use, from one node: it reads its latest state, so two nodes can differ a little. An
// independent one that has answered this request before our own; the worst a wrong figure does is MAX_GAS at GAS_CAP
async function gasOf(v, msgs, memo) {
  let why = null;
  for (const n of [...NODES].sort((a, b) => (v.ok.has(b) - v.ok.has(a)) || ((a.op === "ours") - (b.op === "ours")))) {
    try { return await ask(n, c => SigningStargateClient.createWithSigner(c, guarded(WALLET)).simulate(SENDER, msgs, memo)); }
    catch (e) { if (!why || (chainSaid(e) && !chainSaid(why))) why = e; }
  }
  throw why;
}

// simulate, refuse over the gas ceiling, count the transaction on disk, then sign it with a timeout height and send it
async function signChecked(v, granter, msgs, memo, moving) {
  // the treasury's day first: past it nothing is simulated or signed (keeper.py reads "treasury fee limit" and "opens")
  const spent = feeHeld(feeLog, Date.now());
  if (spent > FEE_DAY_MAX) return { refused: `treasury fee limit: ${(spent / 1e6).toFixed(4)} PHOTON in 24 hours, over ${FEE_DAY_MAX / 1e6}; opens ${new Date(feeOpens(feeLog, Date.now())).toISOString().slice(0, 19)}Z` };
  const price = Number(await agree(v, "the gas price", chainPrice)) / 1e18;
  const { accountNumber, sequence } = await agree(v, "this account", async q => { const a = accountFromAny(await q.auth.account(SENDER)); return { accountNumber: a.accountNumber, sequence: a.sequence }; });
  const limit = Math.ceil(await inTime(v, "the gas", gasOf(v, msgs, memo)) * GAS_MARGIN);
  if (limit > MAX_GAS) return { refused: `gas ${limit} is more than the ceiling ${MAX_GAS}` };
  const fee = calculateFee(limit, GasPrice.fromString(Math.min(price * GAS_HEAD, GAS_CAP).toFixed(9) + "uphoton")), timeout = v.height + TIMEOUT_BLOCKS;
  // the caller may have given up on a request this old, and would not know of what it signs
  if (late(v)) throw tooSlow("the last answer");
  try { capRecord(capLog, granter, moving, Date.now()); feeRecord(feeLog, Number(fee.amount[0].amount), Date.now()); }
  catch (e) { throw new Error("the day's count cannot be kept on disk, nothing signed: " + (e.code || e.message)); }
  const bytes = TxRaw.encode(await OFFLINE.sign(SENDER, msgs, fee, memo, { accountNumber, sequence, chainId: CHAIN_ID }, BigInt(timeout))).finish();
  const result = await land(v, bytes, crypto.createHash("sha256").update(bytes).digest("hex").toUpperCase());
  landedAt = Math.min(result.height, timeout);
  return { result };
}
// send a signed transaction and wait for its block. To our own node, as ever; one that gives no answer may still have
// taken it, so the same bytes go to the next (the chain takes them once) and the transaction is looked for by its hash.
// It counts whatever is said here
async function land(v, bytes, hash) {
  let lost = false;
  for (const n of [...NODES].sort((a, b) => (v.ok.has(b) - v.ok.has(a)) || ((b.op === "ours") - (a.op === "ours")))) {
    try {
      const r = await ask(n, c => c.broadcastTxSync({ tx: bytes }));
      // refused, in the words keeper.py reads; after a lost answer a refusal can mean "already there": look for it
      if (r.code && !lost) throw Object.assign(new Error(`Broadcasting transaction failed with code ${r.code} (codespace: ${r.codespace}). Log: ${r.log}`), { refused: true });
      break;
    } catch (e) {
      if (e.refused) throw e;
      lost = true; logErr(`${n.host} gave no answer to the broadcast of ${hash}: ${reason(e)}`);
    }
  }
  setCache.at = 0;
  const until = Math.min(Date.now() + LAND_MS, v.from + ANSWER_MS);
  let found = null;
  const look = async n => {
    while (!found && Date.now() < until) {
      await sleep(POLL_MS);
      const r = await ask(n, c => c.tx({ hash: Buffer.from(hash, "hex") })).catch(() => null);
      if (r) found = { transactionHash: hash, height: r.height, code: r.result.code, rawLog: r.result.log || "", gasUsed: r.result.gasUsed };
    }
  };
  await Promise.race([sleep(until - Date.now()), ...NODES.map(async n => { await look(n); if (!found) await sleep(until - Date.now()); })]);
  if (!found) throw new Error(`Transaction with ID ${hash} was submitted but was not yet found on the chain. You might want to check later.`);
  return found;
}

function readBody(req) { return new Promise((res, rej) => { let d = ""; req.on("data", c => { d += c; if (d.length > 65536) { rej(new Error("body too large")); req.destroy(); } }); req.on("end", () => res(d)); req.on("error", rej); }); }

const server = http.createServer(async (req, res) => {
  res.setHeader("content-type", "application/json");
  const send = (code, obj) => { res.writeHead(code); res.end(JSON.stringify(obj)); };
  // (red team 2026-10-01) the secret first: an unauthenticated caller gets 401 and never spends the bucket the keeper needs
  if (!authorised(req.headers["x-gata-secret"])) return send(401, { error: "unauthorized" });
  if (!rateTake(rateLog, Date.now())) return send(429, { error: "rate limit: at most " + RATE_MAX + " requests a minute" });
  try {
    if (req.method === "GET" && req.url === "/whoami") {
      const seen = await askHeights(), height = commonHeight(seen, QUORUM);
      return send(height ? 200 : 503, { address: SENDER, chain_id: CHAIN_ID, height, nodes: standing(seen) });
    }
    const v = view();
    if (req.method === "POST" && req.url === "/authz-restake") return await restake(v, JSON.parse(await readBody(req)), send);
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
    // the policy, the day's count and the signature in one turn of the queue: two requests cannot both pass the cap
    const out = await serial(async () => {
      if (capHeld(capLog, granter, Date.now()) + moves.length > MAX_MOVES_DAY) return { code: 400, err: "daily move limit (" + MAX_MOVES_DAY + ") reached" };
      await pin(v);
      const gp = grantProblem(await agree(v, "the grants", q => grantsFor(q, granter, [REDEL_URL])), [REDEL_URL], Date.now());
      if (gp) return { code: 409, err: gp };
      const rk = await bondedSet(v), bad = checkMoves(rk, moves, rk.back);
      if (bad) return { code: 400, err: bad };
      const held = await agree(v, "the delegator's stake", q => stakeOf(q, granter));
      for (const [src, amt] of sumBySrc(moves)) {
        const has = BigInt(held[src] || 0);
        if (has < amt) return { code: 400, err: `not enough delegation at ${src}: ${has} uatone, ${amt} asked` };
      }
      const inner = moves.map(m => ({
        typeUrl: "/cosmos.staking.v1beta1.MsgBeginRedelegate",
        value: MsgBeginRedelegate.encode({ delegatorAddress: granter, validatorSrcAddress: m.src, validatorDstAddress: m.dst, amount: { denom: "uatone", amount: String(m.amount) } }).finish(),
      }));
      const exec = { typeUrl: "/cosmos.authz.v1beta1.MsgExec", value: { grantee: SENDER, msgs: inner } };
      const r = await signChecked(v, granter, [exec], memo.memo, moves.length);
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
async function restake(v, body, send) {
  const { granter, claim, stake } = body;
  // a restake never sends: every claimed reward is staked back, GATA takes no share
  if (body.send != null) return send(400, { error: "a restake never sends" });
  const out = 0n;
  if (!isAcc(granter)) return send(400, { error: "bad granter" });
  if (!Array.isArray(claim) || !claim.length || claim.length > MAX_MOVES || !claim.every(isVal) || new Set(claim).size !== claim.length) return send(400, { error: "bad claim" });
  if (!Array.isArray(stake) || stake.length > MAX_MOVES || !stake.every(s => s && isVal(s.validator) && isAmt(s.amount))) return send(400, { error: "bad stake" });
  const memo = memoOf(body.memo, "GATA AtomOne Restake");
  if (memo.error) return send(400, { error: memo.error });
  const res = await serial(async () => {
    if (capHeld(capLog, granter, Date.now()) + stake.length > MAX_MOVES_DAY) return { code: 400, err: "daily move limit (" + MAX_MOVES_DAY + ") reached" };
    const need = stake.length ? [WDRAW_URL, DELEG_URL] : [WDRAW_URL];
    await pin(v);
    const gp = grantProblem(await agree(v, "the grants", q => grantsFor(q, granter, need)), need, Date.now());
    if (gp) return { code: 409, err: gp };
    const rk = await bondedSet(v), bad = checkStake(rk, stake, rk.back);
    if (bad) return { code: 400, err: bad };
    // rewards must come back to the delegator: otherwise the claim lands elsewhere and a
    // stake of 'the same amount' would be the delegator's own liquid ATONE
    const paidTo = await agree(v, "the withdraw address", async q => (await q.distribution.delegatorWithdrawAddress(granter)).withdrawAddress);
    if (paidTo !== granter) return { code: 409, err: "rewards are paid to another address" };
    const staked = stake.reduce((a, s) => a + BigInt(s.amount), 0n);
    let rewards = 0n;
    for (let go = 1; ; go++) {
      const each = await agree(v, "the pending rewards", q => rewardsOf(q, granter));
      rewards = claim.reduce((a, c) => a + BigInt(each[c] || 0), 0n);
      // short: the keeper may have read them a block later than this one. They grow every block, so look again twice
      if (staked + out <= rewards || go === 3) break;
      await pin(v, v.height + 1);
    }
    if (staked + out > rewards) return { code: 409, err: "more than the rewards pending", rewards };
    if (staked + out === 0n) return { code: 400, err: "nothing to do" };
    const inner = claim.map(v => ({ typeUrl: "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward",
      value: MsgWithdrawDelegatorReward.encode({ delegatorAddress: granter, validatorAddress: v }).finish() }))
      .concat(stake.map(s => ({ typeUrl: "/cosmos.staking.v1beta1.MsgDelegate",
        value: MsgDelegate.encode({ delegatorAddress: granter, validatorAddress: s.validator, amount: { denom: "uatone", amount: String(s.amount) } }).finish() })))
    const exec = { typeUrl: "/cosmos.authz.v1beta1.MsgExec", value: { grantee: SENDER, msgs: inner } };
    const r = await signChecked(v, granter, [exec], memo.memo, stake.length);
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

log("signing as " + SENDER);
askHeights(true).then(seen => {
  if (commonHeight(seen, QUORUM)) log(`nodes: ${standing(seen)}; enough to sign`);
  else logErr(`nodes: ${standing(seen)}; NOT ENOUGH to sign, every request is refused until two stand together`);
});
server.listen(PORT, BIND, () => console.log(`autopilot-signer: listening on ${BIND}:${PORT}`));
