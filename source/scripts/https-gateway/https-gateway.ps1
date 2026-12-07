# Tom's Smile Gym Record - HTTPS入口（3443番）の起動・終了・状態確認
# 使い方: https-gateway.ps1 start | stop | status
# （通常は scripts\https-gateway フォルダの「HTTPS入口 起動.cmd」などをダブルクリックして使います）
#
# 安全のための決まり:
# - 3000番の開発サーバー（dev-server.ps1）には触れない。HTTPS入口は 3000番へ通信を渡すだけの別のプログラム
# - すでに動いていれば、新しく起動しない（二重起動防止）
# - 停止するのは、この HTTPS入口（gateway.mjs）だけ（他の Node には触れない）

param(
    [ValidateSet("start", "stop", "status")]
    [string]$Action = "status"
)

$ErrorActionPreference = "Stop"
$gatewayDir = $PSScriptRoot
$gatewayScript = Join-Path $gatewayDir "gateway.mjs"
$logFile = Join-Path $gatewayDir "gateway.log"
$port = 3443
$url = "https://192.168.0.91:$port"

# この HTTPS入口として動いている Node を探す
function Get-Gateways {
    Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($gatewayScript, [StringComparison]::OrdinalIgnoreCase) -ge 0 } |
        ForEach-Object {
            [pscustomobject]@{
                Pid       = [int]$_.ProcessId
                StartedAt = $_.CreationDate
            }
        }
}

function Test-DevServer {
    $conn = Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue | Select-Object -First 1
    return [bool]$conn
}

function Show-Gateways($gateways) {
    foreach ($g in $gateways) {
        Write-Host "  アドレス : $url"
        Write-Host "  PID      : $($g.Pid)"
        Write-Host "  起動時刻 : $($g.StartedAt)"
    }
}

function Invoke-Status {
    $gateways = @(Get-Gateways)
    if ($gateways.Count -gt 0) {
        Write-Host "● HTTPS入口は動いています。" -ForegroundColor Green
        Show-Gateways $gateways
    } else {
        Write-Host "○ HTTPS入口は止まっています。" -ForegroundColor Yellow
    }
    if (-not (Test-DevServer)) {
        Write-Host "  注意: 3000番の開発サーバーが止まっています。HTTPS入口だけでは画面は開けません。" -ForegroundColor Red
    }
}

function Invoke-Start {
    $gateways = @(Get-Gateways)
    if ($gateways.Count -gt 0) {
        Write-Host "すでに HTTPS入口が動いているため、新しくは起動しません。" -ForegroundColor Green
        Show-Gateways $gateways
        return
    }

    $owner = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($owner) {
        $name = (Get-Process -Id $owner.OwningProcess -ErrorAction SilentlyContinue).ProcessName
        Write-Host "$port 番は別のプログラム（$name / PID $($owner.OwningProcess)）が使っているため、起動を中止しました。" -ForegroundColor Red
        return
    }

    if (-not (Test-DevServer)) {
        Write-Host "注意: 3000番の開発サーバーが止まっています。先に「サーバー起動」を実行してください（HTTPS入口は起動します）。" -ForegroundColor Yellow
    }

    Write-Host "HTTPS入口を起動しています…（画面は出ません。止めるときは「HTTPS入口 停止」を使います）"
    $node = (Get-Command node.exe).Source
    $cmdLine = "`"$node`" `"$gatewayScript`" >> `"$logFile`" 2>&1"
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "`"$cmdLine`"" -WorkingDirectory $gatewayDir -WindowStyle Hidden

    for ($i = 0; $i -lt 15; $i++) {
        Start-Sleep -Seconds 1
        if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
            Write-Host "起動しました。iPadの Safari で $url を開けます。" -ForegroundColor Green
            return
        }
    }
    Write-Host "15秒待っても起動を確認できませんでした。$logFile の最後の行を確認してください。" -ForegroundColor Red
}

function Invoke-Stop {
    $gateways = @(Get-Gateways)
    if ($gateways.Count -eq 0) {
        Write-Host "HTTPS入口は動いていません。停止するものはありません。" -ForegroundColor Yellow
        return
    }
    foreach ($g in $gateways) {
        # HTTPS入口だけを止める（3000番の開発サーバーには影響しない）
        Stop-Process -Id $g.Pid -Force
    }
    Start-Sleep -Seconds 1
    if (@(Get-Gateways).Count -eq 0) {
        Write-Host "HTTPS入口を停止しました。3000番の開発サーバーはそのまま動いています。" -ForegroundColor Green
    } else {
        Write-Host "HTTPS入口が止まりませんでした。「HTTPS入口 状態確認」で確認してください。" -ForegroundColor Red
    }
}

Write-Host "=== Tom's Smile Gym Record HTTPS入口（3443番） ==="
switch ($Action) {
    "start"  { Invoke-Start }
    "stop"   { Invoke-Stop }
    "status" { Invoke-Status }
}
