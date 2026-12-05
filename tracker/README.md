# Evidence Integrity Tracker

Automated chain-of-custody and file-integrity tracking for digital forensics evidence.
Flask + SQLite. Runs on macOS, Windows or Linux with no database install.

## Run it
    python3 -m pip install flask reportlab
    python seed.py      # optional: resets the database with fake sample evidence
    python app.py       # open http://127.0.0.1:5000/demo

## What it checks
- HASH_MISMATCH: file on disk no longer matches the SHA-256 taken at collection
- BROKEN_CHAIN: a transfer starts with someone the record says never held the item
- TIME_GAP: more than 48 hours between custody events (set GAP_HOURS in tracker.py)
- LOG_TAMPERED: a custody record was changed, detected by a hash chain over the log
- UNVERIFIED: item has never been re-checked since it was logged

## Custody report
Each item page and the demo page have a Download custody report (PDF) link. The report re-hashes the
file, lists flags and the full custody history, and has signature lines. It writes nothing to the log.

## Append-only log
Triggers in schema.sql block UPDATE and DELETE on custody_events. The hash chain is a second
layer in case someone bypasses the triggers.

## Files
schema.sql (ERD tables and triggers), tracker.py (logic), report.py (PDF report), app.py (web), seed.py (sample data)

All sample data is fake. The Tamper, Edit and Reset buttons on /demo exist only to run the demo.
