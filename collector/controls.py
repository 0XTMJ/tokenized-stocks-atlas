"""Issuer control powers on Solana: what each stock mint lets its issuer do to holders.

Reads every Solana stock mint account (jsonParsed, 100 per getMultipleAccounts call) and keeps, per mint, which
powers are held and how: mint and freeze authority, Token-2022 permanent delegate (can move or burn tokens in any
account), pause, scaled-UI multiplier, transfer fee (and its rate), transfer hook (set or only reserved), accounts
frozen by default (an allowlist), confidential transfers, metadata update. Then reads each authority key's account
once to say whether it is a plain key (on the ed25519 curve) or program-controlled (a PDA: a multisig vault or an
issuer program).

Authority keys are stored only as short hashes, enough to count how many keys an issuer uses and how many mints one
key controls. Cost: about a dozen RPC calls.
"""
from __future__ import annotations

import hashlib
import time

from .wallets import TOKEN_2022, Rpc, b58decode, on_curve

# role -> (extension name or None for the base mint, field in that extension's state)
ROLES = {
    "mint": (None, "mintAuthority"),
    "freeze": (None, "freezeAuthority"),
    "permanent_delegate": ("permanentDelegate", "delegate"),
    "pause": ("pausableConfig", "authority"),
    "multiplier": ("scaledUiAmountConfig", "authority"),
    "transfer_fee": ("transferFeeConfig", "transferFeeConfigAuthority"),
    "transfer_hook": ("transferHook", "authority"),
    "confidential": ("confidentialTransferMint", "authority"),
    "metadata": ("tokenMetadata", "updateAuthority"),
}


def key_id(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()[:12]


def parse_mint(owner: str, info: dict, epoch: int | None = None) -> tuple[dict, set[str]]:
    """One mint's powers (no keys, only hashes) and the raw authority keys seen (for the key-kind lookup)."""
    ext = {e.get("extension"): (e.get("state") or {}) for e in info.get("extensions") or []}
    rec: dict = {"program": "token-2022" if owner == TOKEN_2022 else "spl-token", "extensions": sorted(ext),
                 "roles": {}}
    keys: set[str] = set()
    for role, (name, fld) in ROLES.items():
        src = info if name is None else ext.get(name)
        if src is None:
            continue
        k = src.get(fld)
        rec["roles"][role] = key_id(k) if k else None   # present but no key = power given up
        if k:
            keys.add(k)
    if "pausableConfig" in ext:
        rec["paused"] = bool(ext["pausableConfig"].get("paused"))
    if "defaultAccountState" in ext:
        rec["default_frozen"] = ext["defaultAccountState"].get("accountState") == "frozen"
    if "transferHook" in ext:
        rec["hook_program_set"] = bool(ext["transferHook"].get("programId"))
    if "transferFeeConfig" in ext:
        tf = ext["transferFeeConfig"]
        newer, older = tf.get("newerTransferFee") or {}, tf.get("olderTransferFee") or {}
        cur = newer if epoch is None or epoch >= int(newer.get("epoch") or 0) else older
        rec["transfer_fee_bps"] = int(cur.get("transferFeeBasisPoints") or 0)
        rec["transfer_fee_next_bps"] = int(newer.get("transferFeeBasisPoints") or 0)
        mx = int(cur.get("maximumFee") or 0)
        rec["transfer_fee_capped"] = 0 < mx < 2 ** 64 - 1
    if "confidentialTransferMint" in ext:
        rec["confidential_auto_approve"] = bool(ext["confidentialTransferMint"].get("autoApproveNewAccounts"))
    return rec, keys


async def scan(rpc: Rpc, mints: list[str]) -> dict:
    try:
        epoch = int((await rpc.call("getEpochInfo", []))["epoch"])
    except Exception:  # noqa: BLE001  (fee rate falls back to the newer schedule)
        epoch = None
    recs: dict[str, dict] = {}
    keys: set[str] = set()
    missing = 0
    for i in range(0, len(mints), 100):
        chunk = mints[i:i + 100]
        res = await rpc.call("getMultipleAccounts", [chunk, {"encoding": "jsonParsed"}])
        for mint, acc in zip(chunk, res["value"]):
            if not acc or not isinstance(acc.get("data"), dict):
                missing += 1
                continue
            rec, ks = parse_mint(acc["owner"], acc["data"]["parsed"]["info"], epoch)
            recs[mint] = rec
            keys |= ks
    # Key kind: plain key (on curve) or program-controlled (PDA); for a PDA, whether a program owns its account.
    kinds: dict[str, dict] = {}
    klist = sorted(keys)
    for i in range(0, len(klist), 100):
        chunk = klist[i:i + 100]
        try:
            res = (await rpc.call("getMultipleAccounts", [chunk, {"encoding": "base64",
                                                                  "dataSlice": {"offset": 0, "length": 0}}]))["value"]
        except Exception:  # noqa: BLE001
            res = [None] * len(chunk)
        for k, a in zip(chunk, res):
            raw = b58decode(k)
            kinds[key_id(k)] = {"kind": "key" if raw and on_curve(raw) else "program",
                                "account_owner": None if a is None else ("system" if a["owner"] == "11111111111111111111111111111111"
                                                                         else "program")}
    return {"as_of": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "epoch": epoch, "mints": recs,
            "keys": kinds, "missing": missing}
