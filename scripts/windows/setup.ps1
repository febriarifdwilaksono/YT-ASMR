# AuraFlow one-click setup for Windows (run via INSTALL-AuraFlow.bat).
# Installs Node.js 22 + ffmpeg if missing, creates .env with random secrets, builds the app, then starts it.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # project folder (two levels up from scripts\windows)
Set-Location -LiteralPath $root
function Say($msg, $color = "Cyan") { Write-Host ""; Write-Host "==> $msg" -ForegroundColor $color }
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }
function Have($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

Write-Host "AuraFlow Studio setup" -ForegroundColor Magenta
Write-Host "Folder: $root"

# 1. Node.js 22+
$nodeOk = $false
if (Have "node") { $v = (node -v) -replace "v",""; if ([int]($v.Split(".")[0]) -ge 22) { $nodeOk = $true } }
if (-not $nodeOk) {
  Say "Installing Node.js 22 LTS (a Windows permission prompt may appear)..."
  if (-not (Have "winget")) { throw "winget is not available. Install Node.js 22 LTS from https://nodejs.org, then run this installer again." }
  winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
  RefreshPath
  if (-not (Have "node")) { throw "Node.js was installed but is not on PATH yet. Close this window and run INSTALL-AuraFlow.bat again." }
}
Say ("Node.js " + (node -v)) "Green"

# 2. ffmpeg 6+
if (-not (Have "ffmpeg")) {
  Say "Installing ffmpeg..."
  winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements
  RefreshPath
  if (-not (Have "ffmpeg")) { throw "ffmpeg was installed but is not on PATH yet. Close this window and run INSTALL-AuraFlow.bat again." }
}
Say ((ffmpeg -hide_banner -version | Select-Object -First 1)) "Green"

# 3. .env with random secrets (only the first time; an existing .env is never overwritten)
if (-not (Test-Path -LiteralPath ".env")) {
  Say "Creating your settings (.env)"
  $email = Read-Host "Your login email"
  do {
    $sec = Read-Host "Choose a login password (10+ characters)" -AsSecureString
    $pw = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
    $bad = ($pw.Length -lt 10) -or $pw.Contains("'")
    if ($pw.Length -lt 10) { Write-Host "Too short, try again." -ForegroundColor Yellow }
    elseif ($pw.Contains("'")) { Write-Host "Please don't use the ' character in this password." -ForegroundColor Yellow }
  } while ($bad)
  $auth = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  $secrets = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  # Values are inserted with a callback (no regex replacement syntax), and "$" is written as "\$" because
  # Next.js expands $VARIABLES in .env files; the password is single-quoted so "#" is not read as a comment.
  $content = Get-Content -LiteralPath "local.env.example" -Raw
  $set = { param($text, $key, $value) [regex]::Replace($text, "(?m)^$key=.*$", [Text.RegularExpressions.MatchEvaluator]{ param($m) "$key=$value" }) }
  $content = & $set $content "AUTH_SECRET" $auth
  $content = & $set $content "SECRETS_KEY" $secrets
  $content = & $set $content "SEED_EMAIL" $email.Trim()
  $content = & $set $content "SEED_PASSWORD" ("'" + $pw.Replace('$', '\$') + "'")
  [IO.File]::WriteAllText((Join-Path $root ".env"), $content)
  Set-Content -LiteralPath (Join-Path $root "SECRETS_KEY-BACKUP.txt") -Value "Keep this somewhere safe (password manager). It decrypts the API keys stored by AuraFlow.`r`nSECRETS_KEY=$secrets"
  Write-Host "Saved .env. A copy of your SECRETS_KEY is in SECRETS_KEY-BACKUP.txt: move it to a password manager, then delete the file." -ForegroundColor Yellow
} else { Say ".env already exists, keeping it" "Green" }

# 4. Install + build
Say "Installing packages (a few minutes the first time)..."
npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm ci failed (see messages above)." }
Say "Building AuraFlow..."
npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed (see messages above)." }

# 5. Start
Say "Starting AuraFlow at http://localhost:3000 (keep this window open; Ctrl+C stops it)" "Green"
Start-Job -ScriptBlock { Start-Sleep -Seconds 8; Start-Process "http://localhost:3000" } | Out-Null
npm start
