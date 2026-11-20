# Starts an already-installed AuraFlow and opens the browser.
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $root
Write-Host "AuraFlow is starting at http://localhost:3000 (keep this window open; Ctrl+C stops it)" -ForegroundColor Green
Start-Job -ScriptBlock { Start-Sleep -Seconds 6; Start-Process "http://localhost:3000" } | Out-Null
npm start
