#!/bin/sh
# Pre-commit guard for GATE 2027 EE private repository
# Blocks accidental secrets, forbidden files, and JS syntax errors.

STAGED=$(git diff --cached --name-only --diff-filter=ACM)
[ -z "$STAGED" ] && exit 0

# 1. Block forbidden filenames / extensions
echo "$STAGED" | while IFS= read -r f; do
  [ -z "$f" ] && continue
  case "$f" in
    .env|.env.*|.dev.vars|.dev.vars.*)
      case "$f" in
        .env.example|.dev.vars.example) ;;
        *) echo "[pre-commit] BLOCKED secret file: $f"; exit 1 ;;
      esac
      ;;
    *.csv|*.pem|*.key|*.p12|*.pfx|*.zip|*.pdf|*.db|*.sqlite|*.sqlite3)
      echo "[pre-commit] BLOCKED forbidden file type: $f"; exit 1 ;;
  esac
done || exit 1

# 2. Scan staged diff added lines for secret patterns (skip self/auto-sync regex defs)
DIFF_SCAN=$(git diff --cached -U0 -- . ':!scripts/auto-sync.ps1' ':!scripts/pre-commit.sh' | grep '^+' | grep -v '^+++')
if printf '%s\n' "$DIFF_SCAN" | grep -Eq '(AQ\.Ab8RN[A-Za-z0-9_-]{20,}|AIzaSy[A-Za-z0-9_-]{25,}|nvapi-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{25,}|ghp_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|service_role["'\'']?[[:space:]]*[:=][[:space:]]*["'\'']?eyJ)'; then
  echo "[pre-commit] BLOCKED: Potential secret/token detected in staged diff!"
  exit 1
fi

# 3. Syntax check staged worker/*.js files via temp .mjs copy
if command -v node >/dev/null 2>&1; then
  for f in $STAGED; do
    case "$f" in
      worker/*.js)
        TMP=$(mktemp /tmp/g27check.XXXXXX.mjs)
        git show ":$f" > "$TMP"
        if ! node --check "$TMP"; then
          rm -f "$TMP"
          echo "[pre-commit] BLOCKED: Syntax error in $f"
          exit 1
        fi
        rm -f "$TMP"
        ;;
    esac
  done
fi

exit 0
