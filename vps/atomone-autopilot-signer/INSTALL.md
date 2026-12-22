# AtomOne Autopilot signer - install on the signer VPS (mainnet)

Signs two jobs, both `MsgExec` on behalf of delegators who granted this address: moves
(`MsgBeginRedelegate`, inside a `StakeAuthorization REDELEGATE`) and restake
(`MsgWithdrawDelegatorReward` + `MsgDelegate`). It never sends anything and cannot move its own coins.

**Whose word it takes (audit 2026-12-22).** The keeper and our own public RPC are on the same box, the one this
signer guards against. So every fact below is asked of all the nodes in `ATOMONE_RPC` at one block height and counts
only when two nodes run by different operators give the same answer; all our own names together count as one operator.
State at a height is the same on every node, so the answers are compared to the letter, and a tolerance (5 blocks) is
needed only for where the nodes stand.

| the three nodes | what happens |
|---|---|
| all answer the same | signs as soon as two have answered |
| one down, slow, on another chain or far behind | the other two carry on |
| one lies | the other two carry on, a line in the journal names the fact and the block |
| one down and the other two differ | refused (500 "rpc: ..."), nothing signed, nothing counted |
| two down, whichever is left, ours included | refused, the same way |
| fewer than two independent operators in `ATOMONE_RPC` | does not start (exit 78), the journal says what is missing |

What two operators lying together could still do: have it stake a delegator's liquid ATONE, or move stake to a
validator outside the window. It still could not send, undelegate, grant or touch its own funds. One figure is one
node's word: the gas a transaction would use (an independent node before ours); the worst a wrong one does is a
transaction that fails or pays for 30M gas, and its fee is in the day's count.

Its own policy, whatever the keeper asks:

- a move's destination must be bonded, not jailed and inside the keeper's window: below the largest fifth (rank 21 of
  100 on) and down to the last slot, less one slot for each validator that could return to the set and push the last
  one out (left it within the unbonding period, holds more than that slot, not tombstoned); the delegator must hold
  at least the amount at each source;
- a restake stakes only on a bonded, unjailed validator above the same bottom guard, only while the delegator's
  rewards are paid to its own address, and no more than the rewards pending on the validators it claims from;
- at most `MAX_MOVES_DAY` redelegations and delegations per delegator in any 24 hours, and the treasury's day: once
  the fees of the last 24 hours, all delegators together, are over `ATOMONE_FEE_DAY_MAX` (default 20 PHOTON), nothing
  more is signed until they drop back under it (400 "treasury fee limit ...; opens <time>");
- both counts are written to disk (day.json and fees.json in the StateDirectory) before the signature is made and are
  never taken back, whatever a node says of the broadcast; when they cannot be written, nothing is signed. A
  transaction the chain refuses therefore costs its place in the day although no fee was paid. Either file, when it
  exists but cannot be read, counts its day as full: it is kept as `<name>.bad-<ms>` and signing opens by itself 24
  hours later, or at once when the file is deleted and the signer restarted. On mainnet the signer does not start
  without a StateDirectory;
- every grant the request needs (REDELEGATE for a move; the reward claim and DELEGATE for a restake) is read from the
  chain first, refused (409) when missing or ending within an hour;
- the secret checked first, then 30 authenticated requests a minute (429): an unauthenticated call is 401 and spends
  nothing; a memo over 64 characters or with control characters is refused;
- every tx is simulated first and refused when gas x 1.25 passes `ATOMONE_MAX_GAS`; it pays the chain's live gas price
  times 1.25, at most 0.25, and with no price two nodes agree on it is refused; its timeout height is 100 blocks past
  a block an independent node has reached;
- a signature is made only within 45 seconds of the request's arrival: whatever a node does, a slow list without a last
  page included, the request is refused then and the queue moves on. Every request is answered within about 112
  seconds, inside the 120 the keeper waits. A lost answer to a broadcast is looked for by the transaction's hash, on every node.

Shares nothing with the payout signer (`gata-signer`, :8787):

| | payout signer | Autopilot signer |
|---|---|---|
| Linux user | `gata-signer` | `atomone-autopilot` |
| unit | `gata-signer` | `atomone-autopilot-signer` |
| code | `/srv/gata-signer/` | `/opt/atomone-autopilot-signer/` |
| key, secret, env | `/etc/gata/...` | `/etc/atomone-autopilot/` |
| port | 8787 | 8788 (WireGuard only) |

Libraries are pinned by `package-lock.json` (cosmjs 0.39: no `elliptic`, which 0.32 used).
Run as root on the VPS; the files arrive with `signer-pull` under
`/opt/signer-sync/dist/vps/atomone-autopilot-signer/`.

```bash
# 0. remove the first try under the old name, if present (it never held a key)
rm -rf /opt/gata-authz-signer

# 1. its own user, the code, the pinned libraries
useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin atomone-autopilot
SRC=/opt/signer-sync/dist/vps/atomone-autopilot-signer
install -d -o root -g atomone-autopilot -m 750 /opt/atomone-autopilot-signer
cp $SRC/{server.mjs,package.json,package-lock.json} /opt/atomone-autopilot-signer/
cd /opt/atomone-autopilot-signer && npm ci --omit=dev --ignore-scripts --no-audit --no-fund
chown -R root:atomone-autopilot /opt/atomone-autopilot-signer && chmod -R g+rX,o-rwx /opt/atomone-autopilot-signer
node --check server.mjs && echo CODE-OK

# 2. the key: paste the 24 words of the chosen address, Enter, then Ctrl-D
install -d -o root -g atomone-autopilot -m 750 /etc/atomone-autopilot
systemd-creds encrypt --name=autopilot_mnemonic - /etc/atomone-autopilot/mnemonic.cred
#    (no words yet? `sudo -u atomone-autopilot node /opt/atomone-autopilot-signer/server.mjs --keygen`
#     prints a fresh mnemonic and address once and stores nothing - write the words down offline)

# 3. the shared secret the keeper on the app box sends with every request
head -c 32 /dev/urandom | base64 | tr -d '/+=' | systemd-creds encrypt --name=autopilot_secret - /etc/atomone-autopilot/secret.cred
chmod 600 /etc/atomone-autopilot/*.cred
printf 'BIND=10.9.0.2\nPORT=8788\nATOMONE_RPC=https://atomone-rpc.gatadao.com,https://atomone-rpc.allinbits.com,https://atomone-rpc.publicnode.com\n' > /etc/atomone-autopilot/signer.env
#    our own node first, then at least two run by two different operators other than us, all https
#    optional: ATOMONE_MAX_GAS=30000000 (the default; the gas limit after the 1.25 margin: 60 moves at ~334k gas each)
chown root:atomone-autopilot /etc/atomone-autopilot/signer.env && chmod 640 /etc/atomone-autopilot/signer.env

# 4. the unit, reachable only from the app box over WireGuard
cp $SRC/atomone-autopilot-signer.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now atomone-autopilot-signer
ufw allow from 10.9.0.1 to any port 8788 proto tcp comment 'atomone autopilot signer'
sleep 5; journalctl -u atomone-autopilot-signer -n 6 --no-pager   # expect: "signing as atone1..." and "nodes: ...; enough to sign"

# 5. hand the secret to the app box ONCE (show it, copy it into the keeper env there, clear the screen)
systemd-creds decrypt --name=autopilot_secret /etc/atomone-autopilot/secret.cred -

# 6. fund the address it signs as with a little PHOTON (fees only; it never needs ATONE)
```

On the app box the keeper then gets `KEEPER_SECRET` (step 5) and `KEEPER_GRANTEE` once
`/whoami` over WireGuard returns the expected address.

Update the code later (after a `signer-pull`):

```bash
SRC=/opt/signer-sync/dist/vps/atomone-autopilot-signer
cp -p /opt/atomone-autopilot-signer/server.mjs /opt/atomone-autopilot-signer/server.mjs.prev   # the way back
cp $SRC/server.mjs /opt/atomone-autopilot-signer/ && node --check /opt/atomone-autopilot-signer/server.mjs
chown root:atomone-autopilot /opt/atomone-autopilot-signer/server.mjs && chmod 640 /opt/atomone-autopilot-signer/server.mjs
systemctl restart atomone-autopilot-signer && sleep 5 && journalctl -u atomone-autopilot-signer -n 6 --no-pager
```

The version of 2026-12-22 does not start on the old `ATOMONE_RPC` line (ours and polkachu, which has no AtomOne RPC):
change that line in `/etc/atomone-autopilot/signer.env` to the three nodes of step 3 before the restart.

If `package-lock.json` changed too, re-run the `npm ci` line of step 1 first (the 2026-09-30 policy
update did not change it: cosmjs 0.39 already takes the timeout height). After the update the journal
logs every refusal as `exec granter=... refused: <why>` / `restake granter=... refused: <why>`; delete
the `.prev` copy once a 00:00 or 12:00 UTC run has gone through.

Environment (`signer.env`, all optional except on the testnet box): `BIND`, `PORT`, `ATOMONE_RPC`,
`CHAIN_ID` (default `atomone-1`; the two-operator rule holds for it and no setting turns it off, another chain id with a single node listed works on that one), `ATOMONE_GAS_HEADROOM` (default 1.25, times the chain's live x/dynamicfee price), `ATOMONE_GAS_PRICE_CAP` (default the number in `ATOMONE_GAS_PRICE`, itself `0.25uphoton`), `MAX_MOVES` (default 60, messages in one request: one transaction, about 20M gas of the block's 100M), `MAX_MOVES_DAY` (default 60, per delegator in any 24 hours; keep it at the keeper's 60), `ATOMONE_MAX_GAS` (default 30000000: 60 moves at ~334k gas each, times the 1.25 margin), `ATOMONE_FEE_DAY_MAX` (default 20000000 uphoton, all fees in any 24 hours; keep it at the keeper's TREASURY_DAY). A number that is not written in plain digits ("60 moves", "30M", "0,25"), or is too
small to make sense, stops the signer at start (exit 78) and the journal names the line; none of them has to be set.
Rotate the secret: re-run step 3's first line, restart, update the app box.
Retire it: `systemctl disable --now atomone-autopilot-signer`; every grant to its address goes inert.

Testnet does NOT run here: its signer runs on the app box with a separate testnet-only
account (`CHAIN_ID=atomone-testnet-1`).
