$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $PSScriptRoot

$runtime = Join-Path $PSScriptRoot ".runtime"
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$log = Join-Path $runtime "service.log"

$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
$node = if ($nodeCommand) {
    $nodeCommand.Source
} else {
    "C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
}

Add-Content -LiteralPath $log -Value "[$(Get-Date -Format s)] StoneRadar service supervisor started"

while ($true) {
    try {
        $existing = Invoke-WebRequest -Uri "http://127.0.0.1:5173/" -UseBasicParsing -TimeoutSec 2
        if ($existing.StatusCode -eq 200) {
            Start-Sleep -Seconds 10
            continue
        }
    } catch {
        # No healthy local service is listening.
    }

    Add-Content -LiteralPath $log -Value "[$(Get-Date -Format s)] Starting local service"
    & $node scripts\run-framework.mjs dev --hostname 127.0.0.1 *>> $log
    Add-Content -LiteralPath $log -Value "[$(Get-Date -Format s)] Service exited; retrying in 5 seconds"
    Start-Sleep -Seconds 5
}
