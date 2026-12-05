"""Batch test for the Evidence Integrity Tracker.

Run from the project folder:  python3 test_batch.py
Uses a temporary database and temporary files. Your demo data is not touched.
Results are printed and saved to test_results.md.
"""
import os
import random
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timedelta, timezone

import tracker as t

SEED = 491          # fixed seed so every run gives the same files and the same results
PER_TYPE = 4
rng = random.Random(SEED)


def ts(hours_ago):
    d = datetime.now(timezone.utc) - timedelta(hours=hours_ago)
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


def codes(conn, eid):
    return {f[0] for f in t.flags_for(conn, eid)}


def make_file(folder, name, size):
    path = os.path.join(folder, name)
    with open(path, "wb") as f:
        f.write(bytes(rng.getrandbits(8) for _ in range(size)))
    return path


# ------------------------------------------------------------ tamper methods
def flip_first(path):
    with open(path, "r+b") as f:
        b = f.read(1); f.seek(0); f.write(bytes([b[0] ^ 0x01]))

def flip_middle(path):
    size = os.path.getsize(path)
    with open(path, "r+b") as f:
        f.seek(size // 2); b = f.read(1); f.seek(size // 2); f.write(bytes([b[0] ^ 0x01]))

def append_byte(path):
    with open(path, "ab") as f:
        f.write(b"\x00")

def truncate_byte(path):
    size = os.path.getsize(path)
    with open(path, "r+b") as f:
        f.truncate(size - 1)

def delete_file(path):
    os.remove(path)

TAMPER_METHODS = [
    ("Flip 1 bit, first byte", flip_first),
    ("Flip 1 bit, middle of file", flip_middle),
    ("Append 1 byte", append_byte),
    ("Remove last byte", truncate_byte),
    ("Delete the file", delete_file),
]


def main():
    work = tempfile.mkdtemp(prefix="tracker_test_")
    schema_src = os.path.join(t.BASE, "schema.sql")
    t.DB_PATH = os.path.join(work, "test.db")
    t.init_db()
    conn = t.connect()

    conn.execute("INSERT INTO handlers (name, role) VALUES ('Examiner A','Examiner')")
    conn.execute("INSERT INTO handlers (name, role) VALUES ('Custodian B','Custodian')")
    conn.execute("INSERT INTO handlers (name, role) VALUES ('Analyst C','Analyst')")
    conn.execute("INSERT INTO cases (case_number, title, opened_at) VALUES ('T-1','Batch test', ?)", (ts(1000),))
    A, B, C = 1, 2, 3
    results = []   # (section, name, passed, total)

    # ---------- Test 1: file tampering ----------
    tamper_rows = []
    caught_total = 0
    for label, method in TAMPER_METHODS:
        caught = 0
        for i in range(PER_TYPE):
            p = make_file(work, f"t_{label[:4]}_{i}.bin", rng.randint(2048, 20000))
            eid = t.log_evidence(conn, 1, f"{label} #{i}", p, A, ts(100))
            method(p)
            t.verify(conn, eid, A)
            if "HASH_MISMATCH" in codes(conn, eid):
                caught += 1
        tamper_rows.append((label, caught, PER_TYPE))
        caught_total += caught
    tampered_n = PER_TYPE * len(TAMPER_METHODS)

    # ---------- Test 2: untouched files (false alarms) ----------
    false_alarms = 0
    clean_n = tampered_n
    for i in range(clean_n):
        p = make_file(work, f"clean_{i}.bin", rng.randint(2048, 20000))
        eid = t.log_evidence(conn, 1, f"Untouched #{i}", p, A, ts(100))
        if i % 2:   # half of them get re-saved with identical content and a new timestamp
            data = open(p, "rb").read()
            open(p, "wb").write(data)
            os.utime(p, (datetime.now().timestamp(), datetime.now().timestamp()))
        t.verify(conn, eid, A)
        if "HASH_MISMATCH" in codes(conn, eid):
            false_alarms += 1

    # ---------- Test 3: custody chain ----------
    broken_caught = 0; gap_caught = 0; fine_wrongly_flagged = 0
    N = 10
    for i in range(N):   # broken chain: B hands off something A still holds
        p = make_file(work, f"bc_{i}.bin", 4096)
        eid = t.log_evidence(conn, 1, f"Broken chain #{i}", p, A, ts(60))
        t.transfer(conn, eid, B, C, "hand-off by someone who never held it", ts(50))
        t.verify(conn, eid, C)
        if "BROKEN_CHAIN" in codes(conn, eid):
            broken_caught += 1
    for i in range(N):   # 5 day gap
        p = make_file(work, f"gap_{i}.bin", 4096)
        eid = t.log_evidence(conn, 1, f"Time gap #{i}", p, A, ts(200))
        t.transfer(conn, eid, A, B, "moved after long gap", ts(80))
        t.verify(conn, eid, B)
        if "TIME_GAP" in codes(conn, eid):
            gap_caught += 1
    for i in range(N):   # proper chain, short gaps
        p = make_file(work, f"ok_{i}.bin", 4096)
        eid = t.log_evidence(conn, 1, f"Proper chain #{i}", p, A, ts(30))
        t.transfer(conn, eid, A, B, "to locker", ts(20))
        t.transfer(conn, eid, B, C, "to analyst", ts(10))
        t.verify(conn, eid, C)
        if t.flags_for(conn, eid):
            fine_wrongly_flagged += 1
    conn.commit()

    # ---------- Test 4: log protection ----------
    ids = [r[0] for r in conn.execute("SELECT id FROM custody_events ORDER BY id LIMIT 20")]
    blocked = 0
    for k, eid in enumerate(ids):
        try:
            if k % 2 == 0:
                conn.execute("UPDATE custody_events SET detail='x' WHERE id=?", (eid,))
            else:
                conn.execute("DELETE FROM custody_events WHERE id=?", (eid,))
            conn.commit()
        except sqlite3.DatabaseError:
            conn.rollback(); blocked += 1
    attempts = len(ids)

    # bypass the triggers, then see whether the hash chain notices
    conn.execute("DROP TRIGGER custody_no_update")
    victims = [r[0] for r in conn.execute(
        "SELECT DISTINCT evidence_id FROM custody_events ORDER BY evidence_id LIMIT 10")]
    chain_caught = 0
    for eid in victims:
        first = conn.execute("SELECT id FROM custody_events WHERE evidence_id=? ORDER BY id LIMIT 1", (eid,)).fetchone()[0]
        conn.execute("UPDATE custody_events SET detail='forged' WHERE id=?", (first,))
        conn.commit()
        if "LOG_TAMPERED" in codes(conn, eid):
            chain_caught += 1
    conn.close()

    # ---------- report ----------
    lines = []
    def out(s=""):
        print(s); lines.append(s)

    out("# Evidence Integrity Tracker: batch test results")
    out(f"Run: {datetime.now().strftime('%Y-%m-%d %H:%M')}   Random seed: {SEED}")
    out("")
    out("## Test 1: file tampering (should be flagged HASH_MISMATCH)")
    out("| Modification | Caught |"); out("|---|---|")
    for label, c, n in tamper_rows:
        out(f"| {label} | {c} of {n} |")
    out(f"| **Total** | **{caught_total} of {tampered_n}** |")
    out("")
    out("## Test 2: untouched files (should NOT be flagged)")
    out(f"False alarms: {false_alarms} of {clean_n} "
        f"(half were re-saved with identical content and a new timestamp)")
    out("")
    out("## Test 3: custody chain")
    out(f"- Broken chain detected: {broken_caught} of {N}")
    out(f"- Five day time gap detected: {gap_caught} of {N}")
    out(f"- Proper chains wrongly flagged: {fine_wrongly_flagged} of {N}")
    out("")
    out("## Test 4: log protection")
    out(f"- Edit or delete attempts blocked by the database: {blocked} of {attempts}")
    out(f"- Forged records caught by the hash chain after the triggers were removed: {chain_caught} of {len(victims)}")
    out("")
    out("## Limits of this test")
    out("- Sample files are random data, not real forensic images.")
    out("- Tampering methods are the five listed in Test 1. Other methods were not tried.")
    out("- A file replaced with a different file that has the same SHA-256 is not tested "
        "(that is not computationally practical).")
    out("- The hash chain cannot catch someone who rewrites the whole log with a valid chain.")

    with open(os.path.join(t.BASE, "test_results.md"), "w") as f:
        f.write("\n".join(lines) + "\n")
    shutil.rmtree(work, ignore_errors=True)

    ok = (caught_total == tampered_n and false_alarms == 0 and broken_caught == N and gap_caught == N
          and fine_wrongly_flagged == 0 and blocked == attempts and chain_caught == len(victims))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
