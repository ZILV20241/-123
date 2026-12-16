param(
    [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$url = "http://127.0.0.1:5173/"
try {
    $existing = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
    if ($existing.StatusCode -eq 200 -and $existing.Content -match "舆镜") {
        Write-Host "舆镜系统已在运行：$url" -ForegroundColor Green
        if ($OpenBrowser) {
            Start-Process $url
        }
        exit 0
    }
} catch {
    # Port 5173 is not serving this application yet.
}

$listener = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    throw "端口 5173 已被其他程序占用，请先释放端口。"
}

$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
$node = if ($nodeCommand) {
    $nodeCommand.Source
} else {
    "C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
}
if (-not (Test-Path -LiteralPath $node)) {
    throw "未找到 Node.js。请安装 Node.js 24，或修复 start-local.ps1 中的 node 路径。"
}

if ($OpenBrowser) {
    Start-Job -ScriptBlock {
        param($target)
        Start-Sleep -Seconds 3
        Start-Process $target
    } -ArgumentList $url | Out-Null
}

Write-Host "正在启动舆镜：$url" -ForegroundColor Cyan
& $node scripts\run-framework.mjs dev --hostname 127.0.0.1
