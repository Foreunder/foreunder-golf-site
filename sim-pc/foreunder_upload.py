"""ForeUnder sim PC -> members portal uploader.

Run after End Session (the remote calls it), or by hand:
    python foreunder_upload.py                 # today's session
    python foreunder_upload.py --date 2026-12-01

What it sends to https://foreundergolfusa.com/api/upload:
  * C:\\ForeUnder Remote\\Shots\\<date> Shots.csv   (ball data + NOW HITTING player/setup, every player)
  * the newest GSPro Portal export PlayerShots_*.csv in the Portal folder, if one was saved in the
    last 3 days (club speed, smash, carry, club number). The server keeps only rows for --date and
    merges them into the same shots by timestamp, so uploading twice never duplicates anything.

Settings live in foreunder_upload.ini next to this script (never commit it; it holds the upload key):
    [portal]
    url = https://foreundergolfusa.com/api/upload
    key = <SIM_UPLOAD_KEY from Netlify>
    player = Jamey            ; whose GSPro Portal exports these are
    shots_dir = C:\\ForeUnder Remote\\Shots
    portal_dir = C:\\Users\\<you>\\Downloads

Standard library only. Writes the result to "Upload status.txt" in shots_dir; exit code 0 = uploaded.
"""
import argparse
import configparser
import datetime as dt
import glob
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))


def load_config():
    cfg = configparser.ConfigParser(inline_comment_prefixes=(";", "#"))
    path = os.path.join(HERE, "foreunder_upload.ini")
    if not cfg.read(path, encoding="utf-8"):
        sys.exit(f"Missing {path}. Copy foreunder_upload.example.ini to foreunder_upload.ini and fill in the key.")
    p = cfg["portal"]
    return {
        "url": p.get("url", "https://foreundergolfusa.com/api/upload"),
        "key": p.get("key", "").strip(),
        "player": p.get("player", "Jamey").strip(),
        "shots_dir": p.get("shots_dir", r"C:\ForeUnder Remote\Shots"),
        "portal_dir": p.get("portal_dir", os.path.join(os.path.expanduser("~"), "Downloads")),
    }


def read_text(path, tries=10):
    # The remote may still be writing the CSV (or it may be open in Excel); wait a little.
    for i in range(tries):
        try:
            with open(path, "r", encoding="utf-8-sig", newline="") as fh:
                return fh.read()
        except PermissionError:
            time.sleep(1.5)
    raise PermissionError(f"{path} is locked (close it in Excel and run the upload again).")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default=dt.date.today().isoformat(), help="session date, YYYY-MM-DD (default today)")
    ap.add_argument("--note", default="", help="session note to add if the session has none")
    args = ap.parse_args()
    cfg = load_config()
    if len(cfg["key"]) < 24:
        sys.exit("foreunder_upload.ini: key is missing or too short.")

    files = []
    shots = os.path.join(cfg["shots_dir"], f"{args.date} Shots.csv")
    if os.path.exists(shots):
        files.append({"name": os.path.basename(shots), "text": read_text(shots)})
    exports = sorted(glob.glob(os.path.join(cfg["portal_dir"], "PlayerShots_*.csv")), key=os.path.getmtime, reverse=True)
    if exports and time.time() - os.path.getmtime(exports[0]) < 3 * 86400:
        files.append({"name": os.path.basename(exports[0]), "text": read_text(exports[0])})

    status_path = os.path.join(cfg["shots_dir"], "Upload status.txt")
    stamp = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if not files:
        msg = f"{stamp}  Nothing to upload for {args.date} (no Shots CSV, no recent Portal export)."
        write_status(status_path, msg)
        print(msg)
        return 0

    body = json.dumps({"player": cfg["player"], "dates": [args.date], "note": args.note, "pc": socket.gethostname(), "files": files}).encode("utf-8")
    req = urllib.request.Request(cfg["url"], data=body, method="POST", headers={
        "content-type": "application/json", "authorization": f"Bearer {cfg['key']}", "user-agent": "ForeUnder-SimPC-Uploader/1.0",
    })
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                result = json.loads(resp.read().decode("utf-8"))
            break
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")
            msg = f"{stamp}  Upload FAILED for {args.date}: HTTP {e.code} {detail}"
            write_status(status_path, msg)
            print(msg)
            return 2
        except (urllib.error.URLError, TimeoutError, socket.timeout) as e:
            if attempt == 2:
                msg = f"{stamp}  Upload FAILED for {args.date}: no connection ({e}). Run it again when the internet is back."
                write_status(status_path, msg)
                print(msg)
                return 3
            time.sleep(5 * (attempt + 1))

    parts = []
    for s in result.get("sessions", []):
        parts.append(f"{s.get('member')}: {s.get('total')} shots (+{s.get('added', 0)} new, {s.get('updated', 0)} updated)")
    for s in result.get("unassigned", []):
        parts.append(f"UNASSIGNED {s.get('member')}: {s.get('total')} shots - link this name to a member in /staff")
    errs = " ".join(result.get("errors", []))
    msg = f"{stamp}  Uploaded {args.date}: " + ("; ".join(parts) or "no shots for that date") + (f"  PROBLEMS: {errs}" if errs else "")
    write_status(status_path, msg)
    print(msg)
    return 0 if result.get("ok") else 1


def write_status(path, line):
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")
    except OSError:
        pass


if __name__ == "__main__":
    sys.exit(main())
