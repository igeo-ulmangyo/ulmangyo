# 매일 아침 9시 현황 (Windows 작업 스케줄러 'ulmangyo-status' 가 실행). 저장소에는 안 올리고 로컬에만 저장한다.
# 결과: reports\status-YYYY-MM-DD.txt (git 제외). 폰 알림은 Claude 세션의 예약이 이 파일을 읽어 보냄
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force (Join-Path $root 'reports') | Out-Null
$file = Join-Path $root ("reports\status-{0}.txt" -f (Get-Date -Format 'yyyy-MM-dd'))
$node = 'C:\nvm4w\nodejs\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$out = & $node src/cli.mjs check 2>&1 | Out-String
"현황 $(Get-Date -Format 'yyyy-MM-dd HH:mm')`r`n`r`n$out" | Out-File -Encoding utf8 $file
# 알림은 폰(Claude 알림)으로만 — PC 알림은 안 씀 (사용자 12/6)
