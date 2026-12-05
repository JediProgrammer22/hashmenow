"""Create a fresh database with fake sample evidence. Run: python seed.py"""
import os
import random
from datetime import datetime, timedelta, timezone

import tracker as t


def ts(days_ago, hour=9):
    d = datetime.now(timezone.utc) - timedelta(days=days_ago)
    return d.replace(hour=hour, minute=0, second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def make_file(name, size, seed):
    path = os.path.join(t.EVIDENCE_DIR, name)
    rng = random.Random(seed)
    with open(path, "wb") as f:
        f.write(bytes(rng.getrandbits(8) for _ in range(size)))
    return path


def main():
    for d in (t.EVIDENCE_DIR, t.PRISTINE_DIR):
        os.makedirs(d, exist_ok=True)
        for f in os.listdir(d):
            os.remove(os.path.join(d, f))
    if os.path.exists(t.DB_PATH):
        os.remove(t.DB_PATH)
    t.init_db()
    conn = t.connect()

    handlers = [("Nate Paige", "Examiner"), ("Dana Ruiz", "Evidence Custodian"),
                ("Marcus Lee", "Lab Analyst"), ("Priya Shah", "Supervisor")]
    ids = {}
    for name, role in handlers:
        ids[name] = conn.execute("INSERT INTO handlers (name, role) VALUES (?,?)", (name, role)).lastrowid

    case_id = conn.execute(
        "INSERT INTO cases (case_number, title, opened_at) VALUES (?,?,?)",
        ("2026-001", "Finance workstation compromise (sample data)", ts(7))).lastrowid

    # Item 1: clean chain, verified
    p1 = make_file("laptop_image_excerpt.dd", 65536, 1)
    e1 = t.log_evidence(conn, case_id, "Laptop disk image excerpt", p1, ids["Nate Paige"], ts(3))
    t.transfer(conn, e1, ids["Nate Paige"], ids["Dana Ruiz"], "Moved to evidence locker", ts(3, 14))
    t.verify(conn, e1, ids["Dana Ruiz"])

    # Item 2: broken chain (Marcus hands it off but never received it)
    p2 = make_file("usb_export.bin", 32768, 2)
    e2 = t.log_evidence(conn, case_id, "USB drive export", p2, ids["Nate Paige"], ts(4))
    t.transfer(conn, e2, ids["Marcus Lee"], ids["Priya Shah"], "Handed to supervisor", ts(3))

    # Item 3: five day gap with no custody record
    p3 = make_file("memory_capture.raw", 49152, 3)
    e3 = t.log_evidence(conn, case_id, "Memory capture", p3, ids["Nate Paige"], ts(6))
    t.transfer(conn, e3, ids["Nate Paige"], ids["Dana Ruiz"], "Moved to evidence locker", ts(1))

    conn.commit()
    conn.close()
    print("Seeded database with 3 sample evidence items.")


if __name__ == "__main__":
    main()
