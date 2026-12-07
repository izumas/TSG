# Tom's Smile Gym Record - 開発サーバーの起動・終了・状態確認
# 使い方: dev-server.ps1 start | stop | status
# （通常は scripts フォルダの「サーバー起動.cmd」などをダブルクリックして使います）
#
# 安全のための決まり:
# - このプロジェクトのサーバーがすでに動いていれば、新しく起動しない（二重起動防止）
# - 停止するのは、このプロジェクトの Next.js サーバーとその起動元だけ（他の Node には触れない）

param(
    [ValidateSet("start", "stop", "status")]
    [string]$Action = "status"
)

$ErrorActionPreference = "Stop"
$projectDir = Split-Path -Parent $PSScriptRoot
$port = 3000
$url = "http://localhost:$port"
$serverMarker = Join-Path $projectDir "node_modules\next\dist\server\lib\start-server.js"
# サーバーの起動元（npm run dev / next dev / それを包む cmd）を見分けるための目印
$launcherPattern = 'run dev|next(\.cmd)?"?\s+dev'

# このプロジェクトで動いている Next.js サーバーを探す
function Get-ProjectServers {
    $all = Get-CimInstance Win32_Process
    $byId = @{}
    foreach ($p in $all) { $byId[[int]$p.ProcessId] = $p }

    foreach ($p in $all) {
        if ($p.Name -ne "node.exe" -or -not $p.CommandLine) { continue }
        if ($p.CommandLine.IndexOf($serverMarker, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }

        # 起動元をさかのぼり、停止するときの一番上のプロセスを決める
        $top = $p
        $parent = $byId[[int]$top.ParentProcessId]
        while ($parent -and ($parent.Name -in @("node.exe", "cmd.exe")) -and $parent.CommandLine -match $launcherPattern) {
            $top = $parent
            $parent = $byId[[int]$top.ParentProcessId]
        }

        # 49152番以上は内部連絡用のポートなので表示しない
        $ports = @(Get-NetTCPConnection -State Listen -OwningProcess $p.ProcessId -ErrorAction SilentlyContinue |
            Where-Object { $_.LocalPort -lt 49152 } |
            Select-Object -ExpandProperty LocalPort -Unique)

        [pscustomobject]@{
            Pid       = [int]$p.ProcessId
            TopPid    = [int]$top.ProcessId
            Ports     = $ports
            StartedAt = $p.CreationDate
        }
    }
}

# 3000番を使っているプロセス（このプロジェクト以外かどうかの確認用）
function Get-PortOwner {
    $conn = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) { return [int]$conn.OwningProcess }
    return $null
}

function Show-Servers($servers) {
    foreach ($s in $servers) {
        $portText = if ($s.Ports.Count -gt 0) { ($s.Ports | ForEach-Object { "http://localhost:$_" }) -join ", " } else { "（準備中）" }
        Write-Host "  アドレス : $portText"
        Write-Host "  PID      : $($s.Pid)"
        Write-Host "  起動時刻 : $($s.StartedAt)"
    }
}

function Invoke-Status {
    $servers = @(Get-ProjectServers)
    if ($servers.Count -gt 0) {
        Write-Host "● サーバーは動いています。" -ForegroundColor Green
        Show-Servers $servers
        return
    }
    Write-Host "○ サーバーは止まっています。" -ForegroundColor Yellow
    $owner = Get-PortOwner
    if ($owner) {
        $name = (Get-Process -Id $owner -ErrorAction SilentlyContinue).ProcessName
        Write-Host "  注意: $port 番は別のプログラム（$name / PID $owner）が使っています。" -ForegroundColor Red
    }
}

function Invoke-Start {
    $servers = @(Get-ProjectServers)
    if ($servers.Count -gt 0) {
        Write-Host "すでにサーバーが動いているため、新しくは起動しません。" -ForegroundColor Green
        Show-Servers $servers
        $open = $servers | Where-Object { $_.Ports -contains $port } | Select-Object -First 1
        if ($open) {
            Write-Host "ブラウザで $url を開きます。"
            Start-Process $url
        }
        return
    }

    $owner = Get-PortOwner
    if ($owner) {
        $name = (Get-Process -Id $owner -ErrorAction SilentlyContinue).ProcessName
        Write-Host "$port 番は別のプログラム（$name / PID $owner）が使っているため、起動を中止しました。" -ForegroundColor Red
        return
    }

    Write-Host "サーバーを起動しています…（最小化された黒い画面がサーバー本体です。閉じると停止します）"
    $title = "Tom's Smile Gym 開発サーバー（この画面を閉じると停止します）"
    Start-Process -FilePath "cmd.exe" `
        -ArgumentList "/k", "title $title & npm run dev -- -p $port" `
        -WorkingDirectory $projectDir `
        -WindowStyle Minimized

    # 最大90秒、サーバーの準備ができるのを待つ
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 1
        $ready = @(Get-ProjectServers) | Where-Object { $_.Ports -contains $port }
        if ($ready) {
            Write-Host "起動しました。ブラウザで $url を開きます。" -ForegroundColor Green
            Start-Process $url
            return
        }
    }
    Write-Host "90秒待っても起動を確認できませんでした。最小化された黒い画面にエラーが出ていないか確認してください。" -ForegroundColor Red
}

function Invoke-Stop {
    $servers = @(Get-ProjectServers)
    if ($servers.Count -eq 0) {
        Write-Host "サーバーは動いていません。停止するものはありません。" -ForegroundColor Yellow
        return
    }

    Write-Host "次のサーバーを停止します。"
    Show-Servers $servers
    $answer = Read-Host "本当に停止しますか？ 停止する場合は y を入力して Enter"
    if ($answer -notin @("y", "Y", "ｙ", "Ｙ")) {
        Write-Host "停止を取りやめました。"
        return
    }

    foreach ($s in $servers) {
        # 起動元から下だけを止める（他の Node のプログラムには影響しない）
        & taskkill.exe /PID $s.TopPid /T /F | Out-Null
    }
    Start-Sleep -Seconds 2

    if (@(Get-ProjectServers).Count -eq 0) {
        Write-Host "停止しました。" -ForegroundColor Green
    } else {
        Write-Host "一部のサーバーが止まりませんでした。「サーバー状態確認」で確認してください。" -ForegroundColor Red
    }
}

Write-Host "=== Tom's Smile Gym Record 開発サーバー ==="
switch ($Action) {
    "start"  { Invoke-Start }
    "stop"   { Invoke-Stop }
    "status" { Invoke-Status }
}
