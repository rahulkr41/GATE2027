param(
  [string]$Message = "",
  [switch]$NoRetry,
  [switch]$SkipPull
)

$ErrorActionPreference = "Stop"

# Ensure Git and GitHub CLI directories are on PATH (for shells started before install)
foreach ($p in @("C:\Program Files\Git\cmd", "C:\Program Files\GitHub CLI")) {
  if ((Test-Path $p) -and ($env:PATH -notlike "*$p*")) {
    $env:PATH = "$p;$env:PATH"
  }
}

# Resolve git executable even when PATH wasn't refreshed yet
$GitCmd = Get-Command git -ErrorAction SilentlyContinue
if ($GitCmd) {
  $GitExe = $GitCmd.Source
} elseif (Test-Path "C:\Program Files\Git\cmd\git.exe") {
  $GitExe = "C:\Program Files\Git\cmd\git.exe"
} else {
  Write-Error "git.exe not found. Please install Git for Windows."
  exit 1
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$LogFile = Join-Path $RepoRoot ".git\auto-sync.log"
function Write-SyncLog([string]$Level, [string]$Text) {
  $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  $line = "[$ts] [$Level] $Text"
  Write-Host $line
  if (Test-Path (Join-Path $RepoRoot ".git")) {
    Add-Content -Path $LogFile -Value $line -ErrorAction SilentlyContinue
  }
}

# Lock file to avoid overlapping sync runs
$LockFile = Join-Path $RepoRoot ".git\auto-sync.lock"
if (Test-Path $LockFile) {
  $age = (Get-Date) - (Get-Item $LockFile).LastWriteTime
  if ($age.TotalMinutes -lt 5) {
    Write-SyncLog "INFO" "Another auto-sync run is active (lock age $([int]$age.TotalSeconds)s). Skipping."
    exit 0
  }
  Remove-Item $LockFile -Force -ErrorAction SilentlyContinue
}
Set-Content -Path $LockFile -Value $PID -ErrorAction SilentlyContinue

try {
  # Check if working tree has changes
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $statusOut = & $GitExe status --porcelain 2>$null
  $ErrorActionPreference = $prevEap
  $hasChanges = -not [string]::IsNullOrWhiteSpace(($statusOut -join "`n"))

  if (-not $hasChanges) {
    # Check if there are unpushed commits ahead of upstream
    $ahead = 0
    $ErrorActionPreference = "Continue"
    $upstream = & $GitExe rev-parse --abbrev-ref --symbolic-full-name "@{u}" 2>$null
    $upCode = $LASTEXITCODE
    if ($upCode -eq 0 -and $upstream) {
      $aheadRaw = & $GitExe rev-list --count "@{u}..HEAD" 2>$null
      if ($LASTEXITCODE -eq 0) { $ahead = [int]($aheadRaw | Select-Object -First 1) }
    }
    $ErrorActionPreference = $prevEap
    if ($ahead -eq 0) {
      Write-SyncLog "INFO" "Working tree clean and up to date. Nothing to sync."
      exit 0
    }
    Write-SyncLog "INFO" "No local edits, pushing $ahead unpushed commit(s)."
  }

  # 1. Secret leak scan on modified/untracked candidate files
  $SecretRegex = '(AQ\.Ab8RN[A-Za-z0-9_-]{20,}|AIzaSy[A-Za-z0-9_-]{25,}|nvapi-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{25,}|ghp_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|service_role["'']?\s*[:=]\s*["'']?eyJ)'
  $ForbiddenExts = @(".env", ".csv", ".pem", ".key", ".p12", ".pfx", ".zip", ".pdf", ".sqlite", ".db")

  $allFiles = & $GitExe ls-files --cached --others --exclude-standard
  $leaks = @()
  foreach ($rel in $allFiles) {
    if ([string]::IsNullOrWhiteSpace($rel)) { continue }
    $full = Join-Path $RepoRoot $rel
    if (-not (Test-Path $full -PathType Leaf)) { continue }
    $leaf = [System.IO.Path]::GetFileName($full)
    $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
    if ($leaf -eq ".dev.vars" -or $leaf -like ".dev.vars.*" -and $leaf -ne ".dev.vars.example") {
      $leaks += "Forbidden secret file: $rel"
      continue
    }
    if ($leaf -eq ".env" -or ($leaf -like ".env.*" -and $leaf -ne ".env.example")) {
      $leaks += "Forbidden env file: $rel"
      continue
    }
    if ($ForbiddenExts -contains $ext) {
      $leaks += "Forbidden file extension ($ext): $rel"
      continue
    }
    # Skip self-scan of regex definition in sync scripts/hooks
    if ($rel -match '^scripts/(auto-sync\.ps1|pre-commit\.sh)$') { continue }
    $item = Get-Item $full
    if ($item.Length -gt 2MB) { continue }
    $content = Get-Content -Path $full -Raw -ErrorAction SilentlyContinue
    if ($content -and $content -match $SecretRegex) {
      $leaks += "Potential secret pattern detected in: $rel"
    }
  }
  if ($leaks.Count -gt 0) {
    Write-SyncLog "ERROR" "Secret scan FAILED — aborting commit/push:"
    $leaks | ForEach-Object { Write-SyncLog "ERROR" "  - $_" }
    exit 2
  }

  # 2. Syntax check on JS worker modules (using temp .mjs copies)
  $NodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if ($NodeCmd) {
    $workerFiles = Get-ChildItem -Path (Join-Path $RepoRoot "worker") -Filter "*.js" -ErrorAction SilentlyContinue
    $tmpDir = Join-Path $env:TEMP ("g27_check_" + $PID)
    New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null
    try {
      foreach ($wf in $workerFiles) {
        $tmpMjs = Join-Path $tmpDir ($wf.BaseName + ".mjs")
        Copy-Item $wf.FullName $tmpMjs -Force
        & $NodeCmd.Source --check $tmpMjs 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) {
          Write-SyncLog "ERROR" "Syntax check FAILED on worker/$($wf.Name) — aborting sync."
          exit 3
        }
      }
    } finally {
      Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-SyncLog "INFO" "Syntax check passed for all worker/*.js modules."
  }

  # 3. Stage & commit local changes if present
  if ($hasChanges) {
    & $GitExe add -A
    $staged = & $GitExe diff --cached --name-only
    if ($staged) {
      if ([string]::IsNullOrWhiteSpace($Message)) {
        $count = ($staged | Measure-Object).Count
        $sample = ($staged | Select-Object -First 3) -join ", "
        if ($count -gt 3) { $sample += " (+$($count - 3) more)" }
        $Message = "chore(auto-sync): update $sample"
      }
      & $GitExe commit -m $Message
      if ($LASTEXITCODE -ne 0) {
        Write-SyncLog "ERROR" "git commit failed (exit $LASTEXITCODE)."
        exit 4
      }
      $shortSha = (& $GitExe rev-parse --short HEAD).Trim()
      Write-SyncLog "OK" "Committed $shortSha — $Message"
    }
  }

  # 4. Verify remote exists
  $remotes = & $GitExe remote
  if (-not ($remotes -contains "origin")) {
    Write-SyncLog "WARN" "No 'origin' remote configured yet. Changes committed locally only."
    exit 0
  }

  $branch = (& $GitExe rev-parse --abbrev-ref HEAD).Trim()
  if ($branch -eq "HEAD") {
    Write-SyncLog "ERROR" "Detached HEAD detected. Aborting push."
    exit 5
  }

  # 5. Pull --rebase --autostash before push (conflict-safe, NEVER --force)
  if (-not $SkipPull) {
    $ErrorActionPreference = "Continue"
    & $GitExe fetch origin $branch 2>$null
    $remoteExists = ($LASTEXITCODE -eq 0)
    $ErrorActionPreference = $prevEap
    if ($remoteExists) {
      $ErrorActionPreference = "Continue"
      & $GitExe pull --rebase --autostash origin $branch 2>&1 | Out-Null
      $pullCode = $LASTEXITCODE
      $ErrorActionPreference = $prevEap
      if ($pullCode -ne 0) {
        Write-SyncLog "ERROR" "Rebase conflict detected! Aborting rebase safely..."
        $ErrorActionPreference = "Continue"
        & $GitExe rebase --abort 2>$null
        $ErrorActionPreference = $prevEap
        $conflictBranch = "conflict/" + (Get-Date).ToString("yyyyMMdd-HHmmss")
        & $GitExe branch $conflictBranch
        Write-SyncLog "ERROR" "Your local work is preserved on branch '$conflictBranch'. Resolve manually before resuming auto-sync."
        exit 6
      }
    }
  }

  # 6. Push with backoff retry (30s / 2m / 10m unless -NoRetry)
  $delays = if ($NoRetry) { @(0) } else { @(0, 30, 120) }
  $pushed = $false
  for ($i = 0; $i -lt $delays.Count; $i++) {
    if ($delays[$i] -gt 0) {
      Write-SyncLog "WARN" "Retrying push in $($delays[$i])s (attempt $($i + 1)/$($delays.Count))..."
      Start-Sleep -Seconds $delays[$i]
    }
    $ErrorActionPreference = "Continue"
    $pushOut = & $GitExe push -u origin $branch 2>&1
    $pushCode = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($pushCode -eq 0) {
      $pushed = $true
      break
    }
    Write-SyncLog "WARN" "Push failed: $($pushOut -join ' ')"
  }

  if (-not $pushed) {
    Write-SyncLog "ERROR" "Push failed after retries. Commit is safe locally; next sync will retry."
    exit 7
  }

  $headSha = (& $GitExe rev-parse --short HEAD).Trim()
  Write-SyncLog "OK" "Synced $headSha to origin/$branch successfully."
  exit 0
}
finally {
  Remove-Item $LockFile -Force -ErrorAction SilentlyContinue
}
