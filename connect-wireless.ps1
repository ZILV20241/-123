param(
    [string]$Serial
)

$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
$adb = Join-Path $PSScriptRoot "tools\android\platform-tools\adb.exe"
if (-not (Test-Path -LiteralPath $adb)) {
    throw "ADB not found: $adb"
}

if (-not $Serial) {
    $deviceLines = @(& $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "^\S+\s+device" })
    if ($deviceLines.Count -ne 1) {
        throw "Connect exactly one authorized USB device, or pass -Serial explicitly."
    }
    $Serial = ($deviceLines[0] -split "\s+")[0]
}

$state = (& $adb -s $Serial get-state 2>$null).Trim()
if ($state -ne "device") {
    throw "ADB device is not authorized: $Serial"
}

$addressLine = (& $adb -s $Serial shell "ip -f inet addr show wlan0") | Where-Object { $_ -match "\binet\s+" } | Select-Object -First 1
if (-not $addressLine -or $addressLine -notmatch "inet\s+(\d+\.\d+\.\d+\.\d+)") {
    throw "Could not determine the phone Wi-Fi IPv4 address."
}
$phoneIp = $Matches[1]
$gatewayLine = (& $adb -s $Serial shell "ip route show table all") | Where-Object { $_ -match "^default via .*dev wlan0" } | Select-Object -First 1
if (-not $gatewayLine) {
    throw "The phone Wi-Fi route is unavailable. Reconnect the phone Wi-Fi and retry."
}

Write-Host "Phone Wi-Fi IP: $phoneIp"
& $adb -s $Serial tcpip 5555
Start-Sleep -Seconds 3
& $adb connect "${phoneIp}:5555"
Start-Sleep -Seconds 1
$networkState = (& $adb -s "${phoneIp}:5555" get-state 2>$null).Trim()
if ($networkState -ne "device") {
    throw "Wireless ADB failed. Confirm the PC and phone are on the same reachable LAN."
}

Write-Host "Wireless ADB connected: ${phoneIp}:5555"
Write-Host "Next: .\run-bridge.ps1 -Serial `"${phoneIp}:5555`""
