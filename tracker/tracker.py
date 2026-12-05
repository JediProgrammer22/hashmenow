"""Core logic: hashing, custody log, and the integrity checks."""
import hashlib
import json
import os
import shutil
import sqlite3
from datetime import datetime, timedelta, timezone

BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE, "custody.db")
EVIDENCE_DIR = os.path.join(BASE, "evidence")
PRISTINE_DIR = os.path.join(BASE, "pristine")
GAP_HOURS = 48          # a gap longer than this between custody events is flagged
GENESIS = "0" * 64


def abs_path(p):
    """Evidence paths are stored relative to the project folder so the project can be moved."""
    return p if os.path.isabs(p) else os.path.join(BASE, p)


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(ts):
    return datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    with open(os.path.join(BASE, "schema.sql")) as f:
        schema = f.read()
    conn = connect()
    conn.executescript(schema)
    conn.commit()
    conn.close()


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------- log writes
def _record_hash(prev_hash, fields):
    payload = prev_hash + json.dumps(fields, sort_keys=True)
    return hashlib.sha256(payload.encode()).hexdigest()


def _event_fields(evidence_id, event_type, from_id, to_id, actor_id,
                  occurred_at, detail, hash_observed, result):
    return {
        "evidence_id": evidence_id, "event_type": event_type,
        "from_handler_id": from_id, "to_handler_id": to_id,
        "actor_id": actor_id, "occurred_at": occurred_at,
        "detail": detail, "hash_observed": hash_observed, "result": result,
    }


def add_event(conn, evidence_id, event_type, from_id=None, to_id=None,
              actor_id=None, occurred_at=None, detail="",
              hash_observed=None, result=None):
    occurred_at = occurred_at or now_iso()
    last = conn.execute(
        "SELECT record_hash FROM custody_events WHERE evidence_id = ? ORDER BY id DESC LIMIT 1",
        (evidence_id,)).fetchone()
    prev = last["record_hash"] if last else GENESIS
    fields = _event_fields(evidence_id, event_type, from_id, to_id, actor_id,
                           occurred_at, detail, hash_observed, result)
    conn.execute(
        """INSERT INTO custody_events
           (evidence_id, event_type, from_handler_id, to_handler_id, actor_id,
            occurred_at, detail, hash_observed, result, prev_hash, record_hash)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        (evidence_id, event_type, from_id, to_id, actor_id, occurred_at,
         detail, hash_observed, result, prev, _record_hash(prev, fields)))


def log_evidence(conn, case_id, label, file_path, collector_id, occurred_at=None):
    """Hash a file and create the evidence row plus its 'acquired' event."""
    digest = sha256_file(file_path)
    size = os.path.getsize(file_path)
    stored_path = os.path.relpath(file_path, BASE)
    occurred_at = occurred_at or now_iso()
    cur = conn.execute(
        """INSERT INTO evidence (case_id, label, file_path, sha256_original, size_bytes, logged_at)
           VALUES (?,?,?,?,?,?)""",
        (case_id, label, stored_path, digest, size, occurred_at))
    eid = cur.lastrowid
    add_event(conn, eid, "acquired", to_id=collector_id, actor_id=collector_id,
              occurred_at=occurred_at, detail="Evidence logged and hashed",
              hash_observed=digest, result="pass")
    return eid


def transfer(conn, evidence_id, from_id, to_id, detail="", occurred_at=None):
    add_event(conn, evidence_id, "transfer", from_id=from_id, to_id=to_id,
              actor_id=from_id, occurred_at=occurred_at, detail=detail or "Custody transfer")


def verify(conn, evidence_id, actor_id):
    """Re-hash the file on disk and log whether it still matches."""
    ev = conn.execute("SELECT * FROM evidence WHERE id = ?", (evidence_id,)).fetchone()
    if not os.path.exists(abs_path(ev["file_path"])):
        add_event(conn, evidence_id, "verify", actor_id=actor_id, detail="File missing from storage",
                  hash_observed=None, result="fail")
        return "fail", None
    digest = sha256_file(abs_path(ev["file_path"]))
    ok = digest == ev["sha256_original"]
    add_event(conn, evidence_id, "verify", actor_id=actor_id,
              detail="Hash matches original" if ok else "HASH MISMATCH: file changed since it was logged",
              hash_observed=digest, result="pass" if ok else "fail")
    return ("pass" if ok else "fail"), digest


# ---------------------------------------------------------------- the checks
def events_for(conn, evidence_id):
    return conn.execute(
        """SELECT e.*, f.name AS from_name, t.name AS to_name, a.name AS actor_name
           FROM custody_events e
           LEFT JOIN handlers f ON f.id = e.from_handler_id
           LEFT JOIN handlers t ON t.id = e.to_handler_id
           LEFT JOIN handlers a ON a.id = e.actor_id
           WHERE e.evidence_id = ? ORDER BY e.id""", (evidence_id,)).fetchall()


def current_holder(conn, evidence_id):
    row = conn.execute(
        """SELECT to_handler_id FROM custody_events
           WHERE evidence_id = ? AND event_type IN ('acquired','transfer')
           ORDER BY id DESC LIMIT 1""", (evidence_id,)).fetchone()
    return row["to_handler_id"] if row else None


def check_log_chain(conn, evidence_id):
    """Recompute every record hash. Catches edits made by bypassing the triggers."""
    prev = GENESIS
    for e in events_for(conn, evidence_id):
        fields = _event_fields(e["evidence_id"], e["event_type"], e["from_handler_id"],
                               e["to_handler_id"], e["actor_id"], e["occurred_at"],
                               e["detail"], e["hash_observed"], e["result"])
        if e["prev_hash"] != prev or e["record_hash"] != _record_hash(prev, fields):
            return False, e["id"]
        prev = e["record_hash"]
    return True, None


def flags_for(conn, evidence_id):
    """Return a list of (code, severity, message). Empty list means clean."""
    flags = []
    events = events_for(conn, evidence_id)

    # 1. Latest verification result
    verifies = [e for e in events if e["event_type"] == "verify"]
    last_check = verifies[-1] if verifies else None
    if last_check is None:
        flags.append(("UNVERIFIED", "warn", "Never re-verified since it was logged"))
    elif last_check["result"] == "fail":
        flags.append(("HASH_MISMATCH", "bad", last_check["detail"]))

    # 2. Broken chain: a transfer must start with the person who actually holds it
    holder = None
    for e in events:
        if e["event_type"] == "acquired":
            holder = e["to_handler_id"]
        elif e["event_type"] == "transfer":
            if e["from_handler_id"] != holder:
                flags.append(("BROKEN_CHAIN", "bad",
                              f"Event #{e['id']}: transfer from {e['from_name']} but the record "
                              f"shows a different person held it"))
            holder = e["to_handler_id"]

    # 3. Time gaps between custody events
    custody = [e for e in events if e["event_type"] in ("acquired", "transfer")]
    for a, b in zip(custody, custody[1:]):
        gap = parse(b["occurred_at"]) - parse(a["occurred_at"])
        if gap > timedelta(hours=GAP_HOURS):
            flags.append(("TIME_GAP", "warn",
                          f"{gap.days} days {gap.seconds // 3600} hours unaccounted for between "
                          f"events #{a['id']} and #{b['id']}"))

    # 4. Log integrity
    ok, bad_id = check_log_chain(conn, evidence_id)
    if not ok:
        flags.append(("LOG_TAMPERED", "bad", f"Custody log record #{bad_id} does not match its hash"))
    return flags


def status_for(flags):
    if any(f[1] == "bad" for f in flags):
        return "bad"
    if flags:
        return "warn"
    return "ok"


# ---------------------------------------------------------------- demo helpers
def tamper_flip_byte(evidence_id, file_path):
    """Demo only: save a pristine copy once, then flip one bit of the first byte."""
    os.makedirs(PRISTINE_DIR, exist_ok=True)
    pristine = os.path.join(PRISTINE_DIR, f"{evidence_id}.bak")
    if not os.path.exists(pristine):
        shutil.copy2(file_path, pristine)
    with open(file_path, "r+b") as f:
        first = f.read(1) or b"\x00"
        f.seek(0)
        f.write(bytes([first[0] ^ 0x01]))


def restore_pristine(evidence_id, file_path):
    pristine = os.path.join(PRISTINE_DIR, f"{evidence_id}.bak")
    if os.path.exists(pristine):
        shutil.copy2(pristine, file_path)
        return True
    return False


def try_edit_record(conn, event_id):
    """Demo only: attempt a direct UPDATE. The trigger should reject it."""
    try:
        conn.execute("UPDATE custody_events SET detail = 'edited by attacker' WHERE id = ?", (event_id,))
        conn.commit()
        return False, "The edit went through. This should never happen."
    except sqlite3.DatabaseError as exc:
        conn.rollback()
        return True, str(exc)
