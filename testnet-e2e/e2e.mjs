// TESTNET end-to-end tool. Every chain call goes to atomone-testnet-1 and refuses anything else.
// The test wallet (atone1dkk5j6j2xcxedn2m4c9r8je3dmmpamle350e33) is kept for reuse, its words sealed in
// /etc/atomone-autopilot-testnet/e2e-wallet.cred; run the tool under systemd-run with both credentials:
//   systemd-run --quiet --wait --pipe -p WorkingDirectory=$PWD \
//     -p LoadCredentialEncrypted=e2e_mnemonic:/etc/atomone-autopilot-testnet/e2e-wallet.cred \
//     -p LoadCredentialEncrypted=autopilot_mnemonic:/etc/atomone-autopilot-testnet/mnemonic.cred \
//     /usr/bin/node $PWD/e2e.mjs <command> ...
// E2E_KEY=<words file> uses another throwaway wallet instead of the kept one (delegate, grant, revoke).
// (node_modules here is a symlink to /opt/atomone-faucet/node_modules, not tracked)
//   node e2e.mjs keygen                 make the test wallet (words kept in ./test.key, 0600, never printed)
//   node e2e.mjs fund <atone> <photon>  send from the testnet Autopilot account (needs its credential)
//   node e2e.mjs delegate <op,op,...> <uatone each>
//   node e2e.mjs grant <allow,...>      Autopilot REDELEGATE + Restake WDRAW/DELEGATE to the grantee, as the page does
//   node e2e.mjs grant-any              Autopilot REDELEGATE with no validator list (any validator)
//   node e2e.mjs revoke                 revoke all three
//   node e2e.mjs login <url>            sign in to the admin API as the testnet operator (needs its credential), print cookie
//   node e2e.mjs keyfile <path>         a new throwaway wallet: words to <path> (0600, never printed), address printed
//   node e2e.mjs send <to> <uatone> <uphoton>   from the test wallet (funds the throwaway wallets of the wallet-path runs)
//   node e2e.mjs propose <title>        a text proposal from the test wallet with the full 10 ATONE deposit (voting tests)
//   node e2e.mjs grant-risky <a> <b>    what the revoke scanner must catch (audit 2026-12-06): an IBC TransferAuthorization
//                                       and a fee allowance to <a>, a GenericAuthorization for MsgTransfer to <b>
import fs from "node:fs";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { Secp256k1HdWallet as AminoWallet } from "@cosmjs/amino";
import { SigningStargateClient, GasPrice } from "@cosmjs/stargate";
import { MsgGrant, MsgRevoke } from "cosmjs-types/cosmos/authz/v1beta1/tx";
import { GenericAuthorization } from "cosmjs-types/cosmos/authz/v1beta1/authz";
import { StakeAuthorization, AuthorizationType } from "cosmjs-types/cosmos/staking/v1beta1/authz";
import { TransferAuthorization } from "cosmjs-types/ibc/applications/transfer/v1/authz";
import { MsgGrantAllowance } from "cosmjs-types/cosmos/feegrant/v1beta1/tx";
import { BasicAllowance } from "cosmjs-types/cosmos/feegrant/v1beta1/feegrant";
const RPC = "https://atomone-testnet-rpc.gatadao.com", CHAIN = "atomone-testnet-1", GRANTEE = "atone10aacrd04k78vlku3n4wwdqh0kmp7zjvhvy2yez";
const KEY = new URL("./test.key", import.meta.url).pathname;
const [cmd, ...a] = process.argv.slice(2);
async function cl(words) {
  const w = await DirectSecp256k1HdWallet.fromMnemonic(words, { prefix: "atone" }); const [acc] = await w.getAccounts();
  const c = await SigningStargateClient.connectWithSigner(RPC, w, { gasPrice: GasPrice.fromString("0.03uphoton") });
  if (await c.getChainId() !== CHAIN) throw new Error("not testnet"); return { c, me: acc.address };
}
const opWords = () => fs.readFileSync(process.env.CREDENTIALS_DIRECTORY + "/autopilot_mnemonic", "utf8").trim();
const testWords = () => { const d = process.env.CREDENTIALS_DIRECTORY;
  if (process.env.E2E_KEY) return fs.readFileSync(process.env.E2E_KEY, "utf8").trim();   // another throwaway wallet (words file, 0600)
  if (d && fs.existsSync(d + "/e2e_mnemonic")) return fs.readFileSync(d + "/e2e_mnemonic", "utf8").trim();
  return fs.readFileSync(KEY, "utf8").trim(); };
const done = r => { console.log(cmd, "code", r.code, "tx", r.transactionHash, r.code ? r.rawLog : ""); process.exit(r.code ? 1 : 0); };
if (cmd === "keygen") {
  if (fs.existsSync(KEY)) { const { me } = await cl(testWords()); console.log("exists", me); process.exit(0); }
  const w = await DirectSecp256k1HdWallet.generate(24, { prefix: "atone" }); fs.writeFileSync(KEY, w.mnemonic, { mode: 0o600 });
  const [x] = await w.getAccounts(); console.log("test wallet", x.address); process.exit(0);
}
if (cmd === "addr") { const w = await DirectSecp256k1HdWallet.fromMnemonic(testWords(), { prefix: "atone" }); console.log((await w.getAccounts())[0].address); process.exit(0); }
if (cmd === "fund") {
  const { c, me } = await cl(opWords()); if (me !== GRANTEE) throw new Error("wrong operator key");
  const to = a[2]; done(await c.sendTokens(me, to, [{ denom: "uatone", amount: String(a[0]) }, { denom: "uphoton", amount: String(a[1]) }], "auto", ""));
}
if (cmd === "delegate") {
  const { c, me } = await cl(testWords());
  const msgs = a[0].split(",").map(v => ({ typeUrl: "/cosmos.staking.v1beta1.MsgDelegate", value: { delegatorAddress: me, validatorAddress: v, amount: { denom: "uatone", amount: String(a[1]) } } }));
  done(await c.signAndBroadcast(me, msgs, "auto", ""));
}
const any = (url, bytes) => ({ typeUrl: url, value: bytes });
if (cmd === "grant-any") {
  // Autopilot REDELEGATE with NO validator list (allow and deny both empty): does the chain take it as "any validator"?
  const { c, me } = await cl(testWords());
  const auth = { typeUrl: "/cosmos.staking.v1beta1.StakeAuthorization", value: StakeAuthorization.encode(StakeAuthorization.fromPartial({ authorizationType: AuthorizationType.AUTHORIZATION_TYPE_REDELEGATE })).finish() };
  done(await c.signAndBroadcast(me, [{ typeUrl: "/cosmos.authz.v1beta1.MsgGrant", value: MsgGrant.fromPartial({ granter: me, grantee: GRANTEE, grant: { authorization: auth } }) }], "auto", "GATA AtomOne Autopilot"));
}
if (cmd === "grant") {
  const { c, me } = await cl(testWords()); const allow = a[0].split(",");
  const stake = (t, list) => any("/cosmos.staking.v1beta1.StakeAuthorization", StakeAuthorization.encode(StakeAuthorization.fromPartial({ authorizationType: t, allowList: { address: list } })).finish());
  const g = auth => ({ typeUrl: "/cosmos.authz.v1beta1.MsgGrant", value: MsgGrant.fromPartial({ granter: me, grantee: GRANTEE, grant: { authorization: auth } }) });

  const msgs = [g(stake(AuthorizationType.AUTHORIZATION_TYPE_REDELEGATE, allow)),
    g(any("/cosmos.authz.v1beta1.GenericAuthorization", GenericAuthorization.encode({ msg: "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward" }).finish())),
    g(stake(AuthorizationType.AUTHORIZATION_TYPE_DELEGATE, a[1] ? a[1].split(",") : allow))];
  done(await c.signAndBroadcast(me, msgs, "auto", "GATA AtomOne Autopilot"));
}
if (cmd === "revoke") {
  const { c, me } = await cl(testWords());
  const r = t => ({ typeUrl: "/cosmos.authz.v1beta1.MsgRevoke", value: MsgRevoke.fromPartial({ granter: me, grantee: GRANTEE, msgTypeUrl: t }) });
  done(await c.signAndBroadcast(me, [r("/cosmos.staking.v1beta1.MsgBeginRedelegate"), r("/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward"), r("/cosmos.staking.v1beta1.MsgDelegate")], "auto", ""));
}
if (cmd === "login") {
  const base = a[0], w = await AminoWallet.fromMnemonic(opWords(), { prefix: "atone" }); const [acc] = await w.getAccounts();
  const ch = await (await fetch(base + "/admin-api/challenge")).json();
  const doc = { chain_id: "", account_number: "0", sequence: "0", fee: { gas: "0", amount: [] }, memo: "",
    msgs: [{ type: "sign/MsgSignData", value: { signer: acc.address, data: Buffer.from(ch.text).toString("base64") } }] };
  const s = await w.signAmino(acc.address, doc);
  const r = await fetch(base + "/admin-api/login", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ address: acc.address, pubkey: s.signature.pub_key.value, signature: s.signature.signature, text: ch.text }) });
  const ck = (r.headers.get("set-cookie") || "").split(";")[0];
  console.log(r.status, JSON.stringify(await r.json())); fs.writeFileSync(new URL("./admin.cookie", import.meta.url).pathname, ck, { mode: 0o600 }); process.exit(r.ok ? 0 : 1);
}
if (cmd === "grant-risky") {
  const { c, me } = await cl(testWords());
  const end = { seconds: BigInt(Math.floor(Date.now() / 1000) + 7 * 86400), nanos: 0 };
  const xfer = { typeUrl: "/ibc.applications.transfer.v1.TransferAuthorization", value: TransferAuthorization.encode(TransferAuthorization.fromPartial({
    allocations: [{ sourcePort: "transfer", sourceChannel: "channel-0", spendLimit: [{ denom: "uatone", amount: "1000000" }] }] })).finish() };
  const gen = { typeUrl: "/cosmos.authz.v1beta1.GenericAuthorization", value: GenericAuthorization.encode(GenericAuthorization.fromPartial({ msg: "/ibc.applications.transfer.v1.MsgTransfer" })).finish() };
  const fee = { typeUrl: "/cosmos.feegrant.v1beta1.BasicAllowance", value: BasicAllowance.encode(BasicAllowance.fromPartial({ spendLimit: [{ denom: "uphoton", amount: "1000000" }], expiration: end })).finish() };
  done(await c.signAndBroadcast(me, [
    { typeUrl: "/cosmos.authz.v1beta1.MsgGrant", value: MsgGrant.fromPartial({ granter: me, grantee: a[0], grant: { authorization: xfer, expiration: end } }) },
    { typeUrl: "/cosmos.authz.v1beta1.MsgGrant", value: MsgGrant.fromPartial({ granter: me, grantee: a[1], grant: { authorization: gen, expiration: end } }) },
    { typeUrl: "/cosmos.feegrant.v1beta1.MsgGrantAllowance", value: MsgGrantAllowance.fromPartial({ granter: me, grantee: a[0], allowance: fee }) }], "auto", ""));
}
if (cmd === "keyfile") {
  if (!a[0] || fs.existsSync(a[0])) throw new Error("give a new file path");
  const w = await DirectSecp256k1HdWallet.generate(24, { prefix: "atone" }); fs.writeFileSync(a[0], w.mnemonic, { mode: 0o600 });
  console.log((await w.getAccounts())[0].address); process.exit(0);
}
if (cmd === "send") {
  const { c, me } = await cl(testWords());
  done(await c.sendTokens(me, a[0], [{ denom: "uatone", amount: String(a[1]) }, { denom: "uphoton", amount: String(a[2]) }].filter(x => +x.amount > 0), "auto", ""));
}
if (cmd === "propose") {
  // AtomOne's gov v1 MsgSubmitProposal has the fields of the SDK's gov v1 message (messages 1 .. summary 6) under its own type URL
  const { MsgSubmitProposal } = await import("cosmjs-types/cosmos/gov/v1/tx");
  const { Registry } = await import("@cosmjs/proto-signing"), { defaultRegistryTypes } = await import("@cosmjs/stargate");
  const w = await DirectSecp256k1HdWallet.fromMnemonic(testWords(), { prefix: "atone" }); const [acc] = await w.getAccounts();
  const c = await SigningStargateClient.connectWithSigner(RPC, w, { gasPrice: GasPrice.fromString("0.03uphoton"),
    registry: new Registry([...defaultRegistryTypes, ["/atomone.gov.v1.MsgSubmitProposal", MsgSubmitProposal]]) });
  if (await c.getChainId() !== CHAIN) throw new Error("not testnet");
  const title = a.join(" ") || "Vote test from the AtomOne app";
  done(await c.signAndBroadcast(acc.address, [{ typeUrl: "/atomone.gov.v1.MsgSubmitProposal", value: MsgSubmitProposal.fromPartial({ messages: [],
    initialDeposit: [{ denom: "uatone", amount: "10000000" }], proposer: acc.address, metadata: "testnet vote test, AtomOne app", title,   // a text proposal needs metadata
    summary: "A testnet text proposal for testing votes from the AtomOne app. It changes nothing." }) }], "auto", ""));
}
console.log("unknown command"); process.exit(2);
