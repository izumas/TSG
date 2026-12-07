# Tom's Smile Gym Record - auto-start / auto-restart wrapper for the HTTPS dev server.
# Launched by Windows Task Scheduler (task: TomsSmileGymRecord-DevHttps) at user logon.
# If "npm run dev:https" exits (crash, etc.), this loop restarts it automatically.
# If port 3443 is already in use, starting is skipped to avoid a duplicate instance.

$projectDir = "C:\Projects\TomsSmileGymRecord"
$logDir = Join-Path $projectDir "logs"
$logFile = Join-Path $logDir "dev-https.log"

if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir | Out-Null
}

Set-Location $projectDir

while ($true) {
    $portInUse = Get-NetTCPConnection -LocalPort 3443 -ErrorAction SilentlyContinue
    if ($portInUse) {
        Add-Content -Path $logFile -Value "[$(Get-Date)] Port 3443 already in use, skipping start."
        Start-Sleep -Seconds 15
        continue
    }

    Add-Content -Path $logFile -Value "[$(Get-Date)] Starting npm run dev:https"
    npm run dev:https *>> $logFile
    Add-Content -Path $logFile -Value "[$(Get-Date)] npm run dev:https exited. Restarting in 5 seconds."
    Start-Sleep -Seconds 5
}
