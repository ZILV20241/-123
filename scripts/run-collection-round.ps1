param(
  [int]$PerKeywordTimeoutSeconds = 300
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$cred = Get-Content (Join-Path $root ".runtime\cloud-admin-credentials.json") -Raw | ConvertFrom-Json
$base = $cred.url.TrimEnd("/")
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$login = @{ username = $cred.username; password = $cred.password } | ConvertTo-Json
Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType "application/json" -Body $login -WebSession $session | Out-Null

function Read-Console {
  Invoke-RestMethod -Uri "$base/api/console?cursor=0" -WebSession $session
}

$logFile = Join-Path $root ".runtime\collection-round.log"
function Write-RoundLog([string]$text) {
  $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $text
  Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
}

$keywords = @((Read-Console).keywords | Where-Object enabled | ForEach-Object text)
Write-RoundLog "开始一轮，关键词 $($keywords.Count) 个"
$roundNumber = 0

foreach ($word in $keywords) {
  $roundNumber++
  $prefix = "采集完成：$word"
  $activePrefix = "采集中：$word"
  try {
    $body = @{ op = "collectNow"; value = $word } | ConvertTo-Json -Compress
    Invoke-RestMethod -Uri "$base/api/console" -Method Post -ContentType "application/json" -Body ([Text.Encoding]::UTF8.GetBytes($body)) -WebSession $session | Out-Null
    Write-RoundLog "[$roundNumber/$($keywords.Count)] 已下发：$word"
  } catch {
    Write-RoundLog "[$roundNumber/$($keywords.Count)] 下发失败：$word · $($_.Exception.Message)"
    continue
  }

  $started = $false
  $deadline = (Get-Date).AddSeconds($PerKeywordTimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    try { $state = Read-Console } catch { continue }
    $task = [string]$state.devices[0].task
    if ($task.StartsWith($activePrefix)) { $started = $true }
    if ($started -and ($task.StartsWith($prefix) -or -not $task.StartsWith("采集中："))) {
      Write-RoundLog "[$roundNumber/$($keywords.Count)] 完成：$word · $task"
      $started = $false
      break
    }
  }
  if ($started) { Write-RoundLog "[$roundNumber/$($keywords.Count)] 超时等待：$word" }
}

$final = Read-Console
Write-RoundLog "一轮结束：云端有效 $($final.posts.Count) 条，负面 $(@($final.posts | Where-Object { $_.aiRisk -ge 1 }).Count) 条，视频 $(@($final.posts | Where-Object { $_.kind -eq '短视频' }).Count) 条"
