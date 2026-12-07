# Tom's Smile Gym Record - 自動起動の登録・解除・状態確認
# 使い方: autostart-task.ps1 register | unregister | status
# （通常は同じフォルダの「自動起動 登録.cmd」などをダブルクリックして使います）
#
# - 登録するのは「今サインインしている Windows ユーザー」で、サインイン時に1回だけ動くタスクです
# - 管理者権限は使いません。ファイアウォールやネットワークの設定には触れません
# - 登録・解除しても、今動いているサーバーは止めません

param(
    [ValidateSet("register", "unregister", "status")]
    [string]$Action = "status"
)

$ErrorActionPreference = "Stop"
$taskName = "TomsSmileGymRecord-AutoStart"
$scriptPath = Join-Path $PSScriptRoot "autostart.ps1"
$logFile = Join-Path $env:LOCALAPPDATA "TomsSmileGymRecord\logs\autostart.log"
$userId = "$env:USERDOMAIN\$env:USERNAME"

function Get-Task { Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue }

function Invoke-Register {
    if (Get-Task) {
        Write-Host "すでに登録されています。内容を最新にするため、登録し直します。"
    }
    $action = New-ScheduledTaskAction -Execute "powershell.exe" `
        -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$scriptPath`"" `
        -WorkingDirectory (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
    # サインインしてから30秒待って起動（ネットワークなどの準備を待つため）
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId
    $trigger.Delay = "PT30S"
    $principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
    # 実行時間の上限なし（初期設定の「3日で強制終了」を無効に）、電源がバッテリーでも動かす、
    # すでに動いているときは新しく動かさない
    $settings = New-ScheduledTaskSettingsSet `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
        -Principal $principal -Settings $settings -Force `
        -Description "Tom's Smile Gym Record: Windows サインイン時に Next.js（3000番）を起動します。" | Out-Null
    Write-Host "登録しました。次回 Windows にサインインしたときから、自動でサーバーが起動します。" -ForegroundColor Green
    Write-Host "（今動いているサーバーはそのままです）"
}

function Invoke-Unregister {
    if (-not (Get-Task)) {
        Write-Host "自動起動は登録されていません。解除するものはありません。" -ForegroundColor Yellow
        return
    }
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-Host "自動起動を解除しました。次回のサインインからは自動で起動しません。" -ForegroundColor Green
    Write-Host "（今動いているサーバーはそのままです。止める場合は「サーバー停止.cmd」を使ってください）"
}

function Invoke-Status {
    $task = Get-Task
    if (-not $task) {
        Write-Host "○ 自動起動は登録されていません。" -ForegroundColor Yellow
    } else {
        $info = $task | Get-ScheduledTaskInfo
        $state = switch ([string]$task.State) {
            "Ready"    { "登録済み（次回サインイン時に起動します）" }
            "Running"  { "登録済み（今、このタスクからサーバーが動いています）" }
            "Disabled" { "登録されていますが、無効になっています" }
            default    { [string]$task.State }
        }
        Write-Host "● 自動起動: $state" -ForegroundColor Green
        if ($info.LastRunTime -and $info.LastRunTime.Year -gt 2000) {
            Write-Host "  前回の実行: $($info.LastRunTime)"
        } else {
            Write-Host "  前回の実行: まだ一度も動いていません"
        }
    }
    Write-Host ""
    if (Test-Path $logFile) {
        Write-Host "--- 記録（ログ）の最後の15行 ---"
        Get-Content -Path $logFile -Tail 15 -Encoding UTF8 | ForEach-Object { Write-Host $_ }
        Write-Host "（ログの場所: $logFile）"
    } else {
        Write-Host "まだ記録（ログ）はありません。"
    }
}

Write-Host "=== Tom's Smile Gym Record 自動起動の設定 ==="
switch ($Action) {
    "register"   { Invoke-Register }
    "unregister" { Invoke-Unregister }
    "status"     { Invoke-Status }
}
