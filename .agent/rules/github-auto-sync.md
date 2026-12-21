---
description: Automatically commit and push verified updates in gate-2027-ee to GitHub (auto-sync branch)
---

# GitHub Auto-Sync Rule (Mode 3)

Whenever you finish making and verifying code or configuration changes inside `D:\GATE 2027\gate-2027-ee\`:

1. Ensure no secrets, API keys, `.env*`, `.dev.vars*`, `*.csv`, raw PDFs, or DB dumps were written into the repo.
2. Run syntax checks on modified Worker modules (`worker/*.js`) and UI scripts (`public/index.html`).
3. Run the controlled auto-sync script:
   ```powershell
   powershell -ExecutionPolicy Bypass -File "D:\GATE 2027\gate-2027-ee\scripts\auto-sync.ps1" -Message "<conventional commit summary>"
   ```
4. Never use `git push --force`, never bypass the pre-commit hook (`--no-verify`), and never initialize `.git` at the parent `D:\GATE 2027\` folder.
5. If a rebase conflict occurs, `auto-sync.ps1` safely aborts the rebase and saves local work to a `conflict/YYYYMMDD-HHmmss` branch — report that branch to the user instead of overwriting history.
