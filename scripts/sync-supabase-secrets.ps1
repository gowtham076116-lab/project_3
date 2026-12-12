# Syncs all non-empty server-only secrets from .env to the linked Supabase project
# without printing any secret values to the terminal.
$ErrorActionPreference = 'Stop'
$envPath = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'

if (-not (Test-Path $envPath)) {
  Write-Error "Missing .env file at $envPath"
  exit 1
}

$serverKeys = @(
  'GOOGLE_APPS_SCRIPT_URL',
  'GOOGLE_SHEETS_SHARED_SECRET',
  'SHEETS_WORKER_SECRET',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET_NAME',
  'R2_PUBLIC_URL',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_VERIFY_SERVICE_SID'
)

$kvArgs = @()
$syncedNames = @()

foreach ($line in Get-Content $envPath) {
  $trimmed = $line.Trim()
  if (-not $trimmed -or $trimmed.StartsWith('#') -or -not $trimmed.Contains('=')) { continue }
  $idx = $trimmed.IndexOf('=')
  $key = $trimmed.Substring(0, $idx).Trim()
  $val = $trimmed.Substring($idx + 1).Trim().Trim('"').Trim("'")
  if ($serverKeys -contains $key -and $val -and ($val -notmatch '^your-')) {
    $kvArgs += "$key=$val"
    $syncedNames += $key
  }
}

if ($kvArgs.Count -eq 0) {
  Write-Host 'No non-empty server secrets found to sync.'
  exit 0
}

Write-Host "Syncing $($syncedNames.Count) secret(s) to Supabase: $($syncedNames -join ', ')"
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  & npx supabase secrets set @kvArgs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host 'Secrets synced successfully.'
} finally {
  Pop-Location
}
