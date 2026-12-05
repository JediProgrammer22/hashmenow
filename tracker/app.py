import os
import uuid

from flask import Flask, Response, flash, redirect, render_template, request, url_for

import report
import tracker as t

app = Flask(__name__)
app.secret_key = "capstone-demo-not-a-real-secret"

if not os.path.exists(t.DB_PATH):
    import seed
    seed.main()


def build_rows(conn):
    rows = []
    for ev in conn.execute(
            "SELECT e.*, c.case_number FROM evidence e JOIN cases c ON c.id = e.case_id ORDER BY e.id"):
        fl = t.flags_for(conn, ev["id"])
        rows.append({"ev": ev, "flags": fl, "status": t.status_for(fl)})
    return rows


@app.route("/")
def dashboard():
    conn = t.connect()
    rows = build_rows(conn)
    counts = {"total": len(rows),
              "ok": sum(r["status"] == "ok" for r in rows),
              "warn": sum(r["status"] == "warn" for r in rows),
              "bad": sum(r["status"] == "bad" for r in rows)}
    conn.close()
    return render_template("dashboard.html", rows=rows, counts=counts)


@app.route("/evidence/<int:eid>")
def evidence(eid):
    conn = t.connect()
    ev = conn.execute("SELECT e.*, c.case_number FROM evidence e JOIN cases c ON c.id = e.case_id "
                      "WHERE e.id = ?", (eid,)).fetchone()
    if ev is None:
        conn.close()
        return "Not found", 404
    fl = t.flags_for(conn, eid)
    data = dict(ev=ev, flags=fl, status=t.status_for(fl), events=t.events_for(conn, eid),
                handlers=conn.execute("SELECT * FROM handlers ORDER BY name").fetchall(),
                holder=t.current_holder(conn, eid))
    conn.close()
    return render_template("evidence.html", **data)


@app.route("/evidence/<int:eid>/report.pdf")
def evidence_report(eid):
    conn = t.connect()
    try:
        pdf, name = report.build_report(conn, eid)
    except LookupError:
        return "Not found", 404
    finally:
        conn.close()
    return Response(pdf, mimetype="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@app.post("/evidence/<int:eid>/verify")
def do_verify(eid):
    conn = t.connect()
    actor = int(request.form["actor_id"])
    result, _ = t.verify(conn, eid, actor)
    conn.commit()
    conn.close()
    flash(("Verification passed: hash matches the original." if result == "pass"
           else "Verification FAILED: this file no longer matches its original hash."), result)
    return redirect(request.form.get("next") or url_for("evidence", eid=eid))


@app.post("/evidence/<int:eid>/transfer")
def do_transfer(eid):
    conn = t.connect()
    t.transfer(conn, eid, int(request.form["from_id"]), int(request.form["to_id"]),
               request.form.get("detail", ""))
    conn.commit()
    conn.close()
    flash("Transfer logged.", "pass")
    return redirect(url_for("evidence", eid=eid))


@app.route("/log", methods=["GET", "POST"])
def log_new():
    conn = t.connect()
    if request.method == "POST":
        up = request.files.get("file")
        if not up or not up.filename:
            flash("Choose a file to log.", "fail")
        else:
            safe = f"{uuid.uuid4().hex[:8]}_{os.path.basename(up.filename)}"
            path = os.path.join(t.EVIDENCE_DIR, safe)
            up.save(path)
            eid = t.log_evidence(conn, int(request.form["case_id"]), request.form["label"] or up.filename,
                                 path, int(request.form["collector_id"]))
            conn.commit()
            conn.close()
            flash("Evidence logged and hashed with SHA-256.", "pass")
            return redirect(url_for("evidence", eid=eid))
    data = dict(cases=conn.execute("SELECT * FROM cases").fetchall(),
                handlers=conn.execute("SELECT * FROM handlers ORDER BY name").fetchall())
    conn.close()
    return render_template("log.html", **data)


# ------------------------------------------------------------------ demo page
@app.route("/demo")
def demo():
    conn = t.connect()
    eid = int(request.args.get("item", 1))
    ev = conn.execute("SELECT * FROM evidence WHERE id = ?", (eid,)).fetchone()
    if ev is None:
        conn.close()
        return redirect(url_for("demo"))
    fl = t.flags_for(conn, eid)
    fpath = t.abs_path(ev["file_path"])
    live = t.sha256_file(fpath) if os.path.exists(fpath) else None
    data = dict(ev=ev, flags=fl, status=t.status_for(fl), events=t.events_for(conn, eid),
                items=conn.execute("SELECT id, label FROM evidence ORDER BY id").fetchall(),
                handlers=conn.execute("SELECT * FROM handlers ORDER BY name").fetchall(),
                live_hash=live, matches=(live == ev["sha256_original"]))
    conn.close()
    return render_template("demo.html", **data)


@app.post("/demo/<int:eid>/tamper")
def demo_tamper(eid):
    conn = t.connect()
    ev = conn.execute("SELECT * FROM evidence WHERE id = ?", (eid,)).fetchone()
    t.tamper_flip_byte(eid, t.abs_path(ev["file_path"]))
    conn.close()
    flash("One bit of the first byte was flipped. The log has not been told, which is the point.", "warn")
    return redirect(url_for("demo", item=eid))


@app.post("/demo/<int:eid>/edit-record")
def demo_edit(eid):
    conn = t.connect()
    first = conn.execute("SELECT id FROM custody_events WHERE evidence_id = ? ORDER BY id LIMIT 1",
                         (eid,)).fetchone()
    rejected, message = t.try_edit_record(conn, first["id"])
    conn.close()
    flash(("Edit rejected by the database: " + message) if rejected else message,
          "pass" if rejected else "fail")
    return redirect(url_for("demo", item=eid))


@app.post("/demo/<int:eid>/reset")
def demo_reset(eid):
    conn = t.connect()
    ev = conn.execute("SELECT * FROM evidence WHERE id = ?", (eid,)).fetchone()
    restored = t.restore_pristine(eid, t.abs_path(ev["file_path"]))
    conn.close()
    flash("File restored from the pristine copy. Verify again to log the result."
          if restored else "Nothing to restore: the file was never tampered with.", "pass")
    return redirect(url_for("demo", item=eid))


if __name__ == "__main__":
    app.run(debug=False, port=5000)
