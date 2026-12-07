# Tom's Smile Gym Record - Windows サインイン時の自動起動
# タスクスケジューラ（タスク名: TomsSmileGymRecord-AutoStart）から、サインイン時に1回だけ実行されます。
#
# 安全のための決まり:
# - このプロジェクトのサーバーがすでに動いていれば、何もせず終了（二重起動防止）
# - 3000番を別のプログラムが使っていれば、何もせず終了
# - 「-p 3000」を指定して起動するので、3001番などへ勝手に切り替わらない（3000番が使えなければエラーで止まる）
# - 止まっても自動で再起動はしない（以前、再起動の繰り返しで不具合が出たため）
# - ログには起動・停止・エラーの記録だけを残し、アクセス記録（どの画面を開いたか）は残さない
#   メールアドレスや、パスワード・キーらしき文字は伏せ字にする

$ErrorActionPreference = "Stop"
$projectDir = "C:\Projects\TomsSmileGymRecord"
$port = 3000
$serverMarker = Join-Path $projectDir "node_modules\next\dist\server\lib\start-server.js"

# ログの置き場所（プロジェクトの外。外部に渡すZIPなどに混ざらないようにするため）
$logDir = Join-Path $env:LOCALAPPDATA "TomsSmileGymRecord\logs"
$logFile = Join-Path $logDir "autostart.log"
$maxLogBytes = 1MB

function Write-Log([string]$message) {
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message
    Add-Content -Path $logFile -Value $line -Encoding UTF8
}

# 秘密情報・会員情報が混ざらないように1行を整える。残さない行は $null を返す
function Format-SafeLine([string]$line) {
    if ([string]::IsNullOrWhiteSpace($line)) { return $null }
    # アクセス記録（GET /members/... 200 in 30ms のような行）は残さない
    if ($line -match '^\s*(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s') { return $null }
    # メールアドレスを伏せ字に
    $line = $line -replace '[\w.+-]+@[\w-]+(\.[\w-]+)+', '[メール伏せ字]'
    # パスワード・キー・トークンらしき値を伏せ字に
    $line = $line -replace '(?i)(password|passwd|secret|token|apikey|api_key|service_role|anon_key|authorization|bearer)(\S*\s*[:=]?\s*)\S+', '$1$2[伏せ字]'
    # Supabase のキーのような長い文字列（eyJ... で始まるもの）を伏せ字に
    $line = $line -replace 'eyJ[\w-]{10,}(\.[\w-]+)*', '[伏せ字]'
    # URL の ? 以降（検索語などが入ることがある）を伏せ字に
    $line = $line -replace '(https?://\S+?)\?\S*', '$1?[伏せ字]'
    if ($line.Length -gt 300) { $line = $line.Substring(0, 300) + "…（省略）" }
    return $line
}

if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
# ログが大きくなりすぎたら1世代だけ残して入れ替える
if ((Test-Path $logFile) -and (Get-Item $logFile).Length -gt $maxLogBytes) {
    Move-Item -Path $logFile -Destination "$logFile.old" -Force
}

try {
    Write-Log "---- 自動起動の処理を開始しました（ユーザー: $env:USERNAME） ----"

    # 1. このプロジェクトのサーバーがすでに動いているか
    $running = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($serverMarker, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
    if ($running.Count -gt 0) {
        Write-Log "すでにサーバーが動いているため、起動しませんでした。（PID: $(($running | ForEach-Object ProcessId) -join ', ')）"
        exit 0
    }

    # 2. 3000番を別のプログラムが使っていないか
    $conn = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) {
        $name = (Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue).ProcessName
        Write-Log "$port 番を別のプログラム（$name / PID $($conn.OwningProcess)）が使っているため、起動を中止しました。"
        exit 0
    }

    # 3. 必要なものがそろっているか
    if (-not (Test-Path (Join-Path $projectDir "package.json"))) {
        Write-Log "エラー: アプリのフォルダが見つかりません: $projectDir"
        exit 1
    }
    $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
    if (-not $npm) {
        Write-Log "エラー: npm.cmd が見つかりません。Node.js が入っているか確認してください。"
        exit 1
    }

    # 4. 起動（終了するまでここで待ち、出力は整えてからログへ）
    Set-Location $projectDir
    Write-Log "サーバーを起動します: npm.cmd run dev -- -p $port （フォルダ: $projectDir）"
    $ErrorActionPreference = "Continue"
    try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
    # cmd.exe 経由で起動（PowerShell 5.1 が「--」を消してしまう問題を避けるため。
    # また、既存の「サーバー停止.cmd」がこの起動元を見つけて止められるようにするため）
    & cmd.exe /d /c "npm.cmd run dev -- -p $port 2>&1" | ForEach-Object {
        $safe = Format-SafeLine ([string]$_)
        if ($safe) { Write-Log "  $safe" }
    }
    Write-Log "サーバーが終了しました。（終了コード: $LASTEXITCODE）自動での再起動はしません。"
}
catch {
    Write-Log ("エラー: " + (Format-SafeLine $_.Exception.Message))
    exit 1
}
