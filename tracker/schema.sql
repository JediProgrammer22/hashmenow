PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS handlers (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE,
    role  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cases (
    id           INTEGER PRIMARY KEY,
    case_number  TEXT NOT NULL UNIQUE,
    title        TEXT NOT NULL,
    opened_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence (
    id               INTEGER PRIMARY KEY,
    case_id          INTEGER NOT NULL REFERENCES cases(id),
    label            TEXT NOT NULL,
    file_path        TEXT NOT NULL,
    sha256_original  TEXT NOT NULL CHECK (length(sha256_original) = 64),
    size_bytes       INTEGER NOT NULL,
    logged_at        TEXT NOT NULL
);

-- Append-only log of everything that happens to a piece of evidence.
CREATE TABLE IF NOT EXISTS custody_events (
    id               INTEGER PRIMARY KEY,
    evidence_id      INTEGER NOT NULL REFERENCES evidence(id),
    event_type       TEXT NOT NULL CHECK (event_type IN ('acquired', 'transfer', 'verify')),
    from_handler_id  INTEGER REFERENCES handlers(id),
    to_handler_id    INTEGER REFERENCES handlers(id),
    actor_id         INTEGER REFERENCES handlers(id),
    occurred_at      TEXT NOT NULL,
    detail           TEXT NOT NULL DEFAULT '',
    hash_observed    TEXT,
    result           TEXT CHECK (result IN ('pass', 'fail')),
    prev_hash        TEXT NOT NULL,
    record_hash      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_evidence ON custody_events(evidence_id, occurred_at);

-- The log cannot be edited or deleted, even by a direct SQL statement.
CREATE TRIGGER IF NOT EXISTS custody_no_update
BEFORE UPDATE ON custody_events
BEGIN
    SELECT RAISE(ABORT, 'custody log is append-only: updates are not allowed');
END;

CREATE TRIGGER IF NOT EXISTS custody_no_delete
BEFORE DELETE ON custody_events
BEGIN
    SELECT RAISE(ABORT, 'custody log is append-only: deletes are not allowed');
END;
