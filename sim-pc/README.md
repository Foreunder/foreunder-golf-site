# Sim PC → members portal uploader

`foreunder_upload.py` sends a finished session to the portal (`/api/upload`). This folder is **not** published (blocked in `netlify.toml`).

## One-time setup on the sim PC (DESKTOP-GMLSGO2)
1. Copy `foreunder_upload.py` and `foreunder_upload.example.ini` into `C:\ForeUnder Remote\`.
2. Rename the copy of the example to `foreunder_upload.ini` and paste the `SIM_UPLOAD_KEY` value from Netlify into `key =`. Set `portal_dir` to the folder GSPro Portal exports download to.
3. Test it: `python "C:\ForeUnder Remote\foreunder_upload.py" --date 2026-11-29`. The result line is printed and appended to `C:\ForeUnder Remote\Shots\Upload status.txt`.

## Hook it to End Session
In `foreunder_remote.py`, at the end of the End Session handler, add one non-blocking line so the remote never waits on the internet:

```python
subprocess.Popen([sys.executable, r"C:\ForeUnder Remote\foreunder_upload.py"], cwd=r"C:\ForeUnder Remote", creationflags=subprocess.CREATE_NO_WINDOW)
```

## What gets sent
- `Shots\<date> Shots.csv`: R10 ball data with NOW HITTING player and setup. Each player name goes to the member who has that name under "Also known as". An unknown name (a guest) shows up as **Unassigned** on the staff dashboard.
- The newest `PlayerShots_*.csv` Portal export from the last 3 days, if there is one: club speed, smash, carry, club number. It's matched to the same shots by timestamp (±1.5 s). Only rows for the session date are used.

Uploading twice is safe. Matching shots only get their missing numbers filled in, and staff tag fixes are never overwritten.
