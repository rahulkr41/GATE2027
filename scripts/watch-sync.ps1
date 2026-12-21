param(
  [int]$DebounceSeconds = 45
)

$RepoRoot = Split-Path -Parent $PSScriptRoot
$SyncScript = Join-Path $PSScriptRoot "auto-sync.ps1"
$LogFile = Join-Path $RepoRoot ".git\auto-sync.log"

function Write-WatchLog([string]$Text) {
  $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  $line = "[$ts] [WATCH] $Text"
  Write-Host $line
  if (Test-Path (Join-Path $RepoRoot ".git")) {
    Add-Content -Path $LogFile -Value $line -ErrorAction SilentlyContinue
  }
}

$IgnoreRegex = '(\\.git\\|\\node_modules\\|\\.wrangler\\|\\backups\\|\.log$|\.tmp$|\.swp$|~$|\.lock$)'

$watcher = New-Object System.IO.FileSystemWatcher
$watcher.Path = $RepoRoot
$watcher.IncludeSubdirectories = $true
$watcher.NotifyFilter = [System.IO.NotifyFilters]'FileName, LastWrite, DirectoryName'
$watcher.EnableRaisingEvents = $true

$script:Dirty = $false
$script:LastEventAt = [DateTime]::MinValue
$script:ChangedFiles = New-Object System.Collections.Generic.HashSet[string]

$onChange = {
  param($sender, $e)
  if ($e.FullPath -match $using:IgnoreRegex) { return }
  $script:Dirty = $true
  $script:LastEventAt = Get-Date
  [void]$script:ChangedFiles.Add($e.Name)
}

$regs = @(
  Register-ObjectEvent -InputObject $watcher -EventName Changed -Action {
    if ($Event.SourceEventArgs.FullPath -match '(\\.git\\|\\node_modules\\|\\.wrangler\\|\\backups\\|\.log$|\.tmp$|\.swp$|~$|\.lock$)') { return }
    $global:__g27WatchDirty = $true
    $global:__g27WatchLast = Get-Date
    if (-not $global:__g27WatchSet) { $global:__g27WatchSet = New-Object System.Collections.Generic.HashSet[string] }
    [void]$global:__g27WatchSet.Add($Event.SourceEventArgs.Name)
  },
  Register-ObjectEvent -InputObject $watcher -EventName Created -Action {
    if ($Event.SourceEventArgs.FullPath -match '(\\.git\\|\\node_modules\\|\\.wrangler\\|\\backups\\|\.log$|\.tmp$|\.swp$|~$|\.lock$)') { return }
    $global:__g27WatchDirty = $true
    $global:__g27WatchLast = Get-Date
    if (-not $global:__g27WatchSet) { $global:__g27WatchSet = New-Object System.Collections.Generic.HashSet[string] }
    [void]$global:__g27WatchSet.Add($Event.SourceEventArgs.Name)
  },
  Register-ObjectEvent -InputObject $watcher -EventName Deleted -Action {
    if ($Event.SourceEventArgs.FullPath -match '(\\.git\\|\\node_modules\\|\\.wrangler\\|\\backups\\|\.log$|\.tmp$|\.swp$|~$|\.lock$)') { return }
    $global:__g27WatchDirty = $true
    $global:__g27WatchLast = Get-Date
    if (-not $global:__g27WatchSet) { $global:__g27WatchSet = New-Object System.Collections.Generic.HashSet[string] }
    [void]$global:__g27WatchSet.Add($Event.SourceEventArgs.Name)
  },
  Register-ObjectEvent -InputObject $watcher -EventName Renamed -Action {
    if ($Event.SourceEventArgs.FullPath -match '(\\.git\\|\\node_modules\\|\\.wrangler\\|\\backups\\|\.log$|\.tmp$|\.swp$|~$|\.lock$)') { return }
    $global:__g27WatchDirty = $true
    $global:__g27WatchLast = Get-Date
    if (-not $global:__g27WatchSet) { $global:__g27WatchSet = New-Object System.Collections.Generic.HashSet[string] }
    [void]$global:__g27WatchSet.Add($Event.SourceEventArgs.Name)
  }
)

$global:__g27WatchDirty = $false
$global:__g27WatchLast = [DateTime]::MinValue
$global:__g27WatchSet = New-Object System.Collections.Generic.HashSet[string]

Write-WatchLog "Watching '$RepoRoot' (debounce: ${DebounceSeconds}s). Press Ctrl+C to stop."

try {
  while ($true) {
    Start-Sleep -Seconds 3
    if ($global:__g27WatchDirty -and ((Get-Date) - $global:__g27WatchLast).TotalSeconds -ge $DebounceSeconds) {
      $filesList = @($global:__g27WatchSet)
      $global:__g27WatchDirty = $false
      $global:__g27WatchSet.Clear()
      $sample = ($filesList | Select-Object -First 3) -join ", "
      if ($filesList.Count -gt 3) { $sample += " (+$($filesList.Count - 3) more)" }
      $msg = if ($sample) { "chore(watch-sync): $sample" } else { "chore(watch-sync): auto-save changes" }
      Write-WatchLog "Debounce elapsed — running auto-sync ($msg)..."
      & powershell -NoProfile -ExecutionPolicy Bypass -File $SyncScript -Message $msg -NoRetry
    }
  }
}
finally {
  $watcher.EnableRaisingEvents = $false
  $watcher.Dispose()
  foreach ($r in $regs) { Unregister-Event -SubscriptionId $r.Id -ErrorAction SilentlyContinue }
  Write-WatchLog "Watcher stopped cleanly."
}
