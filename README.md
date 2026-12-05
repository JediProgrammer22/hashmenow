# #hashmenow: Evidence Integrity Tracker

IT 499 Capstone, Cal State Channel Islands. Nate Paige, advised by Prof. Thoms.

#hashmenow fingerprints each evidence file with SHA-256 when it is collected, records every handoff in an append-only log sealed with a hash chain, and flags anything that breaks the chain of custody.

- **Live site and interactive demo:** https://hashmenow.com
- **Poster (PDF):** [media/hashmenow-poster.pdf](media/hashmenow-poster.pdf)
- **Tracker source code:** [tracker/](tracker/)

## Background

Digital evidence can be challenged in court if no one can show it stayed unchanged and who handled it. Spreadsheets and one-time hash tools miss silent changes and edits. #hashmenow tracks each item across every handoff and flags five problems on its own:

| Flag | Meaning |
| --- | --- |
| HASH_MISMATCH | The file no longer matches the SHA-256 taken at collection |
| BROKEN_CHAIN | A handoff came from someone the record says never held the item |
| LOG_TAMPERED | A custody record was changed, caught by the hash chain |
| TIME_GAP | More than 48 hours between custody events |
| UNVERIFIED | Nobody has re-checked the item since it was logged |

## Results

| Test | Result |
| --- | --- |
| Modified files caught (bit flips, added/removed bytes, deletion) | 20 of 20 |
| False alarms on untouched files | 0 of 20 |
| Broken custody chains caught | 10 of 10 |
| Five-day time gaps caught | 10 of 10 |
| Log edits and deletes blocked by the database | 20 of 20 |
| Forged records caught by the hash chain | 10 of 10 |

Full results: [tracker/test_results.md](tracker/test_results.md)

## Demo

The website is the demo. Pick a seized device, image it through a write blocker, flip a single bit, hand the evidence to the wrong person, and try to edit the log. The fingerprint check and the custody log catch each one. Everything runs in the browser with sample data.

## Run the tracker yourself

    cd tracker
    python3 -m pip install flask reportlab
    python3 seed.py     # optional: loads fake sample evidence
    python3 app.py      # open http://127.0.0.1:5000/demo

## About me

I'm Nate Paige, an Information Technology student at Cal State Channel Islands with a focus on digital forensics. I built #hashmenow solo: the Flask and SQLite tracker, the custody log and hash chain, the PDF report, the batch tests and this site.

All cases, people and files in the demo are sample data. Method informed by NIST SP 800-86 and ISO/IEC 27037.
