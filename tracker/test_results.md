# Evidence Integrity Tracker: batch test results
Run: 2026-11-27 21:38   Random seed: 491

## Test 1: file tampering (should be flagged HASH_MISMATCH)
| Modification | Caught |
|---|---|
| Flip 1 bit, first byte | 4 of 4 |
| Flip 1 bit, middle of file | 4 of 4 |
| Append 1 byte | 4 of 4 |
| Remove last byte | 4 of 4 |
| Delete the file | 4 of 4 |
| **Total** | **20 of 20** |

## Test 2: untouched files (should NOT be flagged)
False alarms: 0 of 20 (half were re-saved with identical content and a new timestamp)

## Test 3: custody chain
- Broken chain detected: 10 of 10
- Five day time gap detected: 10 of 10
- Proper chains wrongly flagged: 0 of 10

## Test 4: log protection
- Edit or delete attempts blocked by the database: 20 of 20
- Forged records caught by the hash chain after the triggers were removed: 10 of 10

## Limits of this test
- Sample files are random data, not real forensic images.
- Tampering methods are the five listed in Test 1. Other methods were not tried.
- A file replaced with a different file that has the same SHA-256 is not tested (that is not computationally practical).
- The hash chain cannot catch someone who rewrites the whole log with a valid chain.
