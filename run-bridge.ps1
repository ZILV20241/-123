param(
    [string]$Serial,
    [switch]$Once
)

$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$bridgeArgs = @(
    "public\bridge.py",
    "--config", ".runtime\collector-config.json"
)
if ($Serial) {
    $bridgeArgs += @("--serial", $Serial)
}
if ($Once) {
    $bridgeArgs += "--once"
}

python @bridgeArgs
