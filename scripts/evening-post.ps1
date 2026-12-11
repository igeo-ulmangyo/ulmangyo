# 매일 저녁 글을 이 PC(국내 IP)에서 올린다 — 11번가 OpenAPI 가 해외 IP(Actions)를 막아서 (2026-12-07 사용자 결정).
# Windows 작업 스케줄러 'ulmangyo-evening' 이 20:15 에 실행(12/11, 게시가 20~21시에 끝나게 — 3~4분 걸림, 20시대에만 실행). PC 가 꺼져 있으면 Actions daily-post(20:30 예약, 실제 21시 전후)가 대신 올린다
# (11번가 없이). 같은 날 두 번 올리지 않는 건 data/posted.jsonl 이 막는다. 로그는 reports\evening-날짜.log (git 제외)
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force (Join-Path $root 'reports') | Out-Null
$log = Join-Path $root ("reports\evening-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
function Write-Log($m) { "$(Get-Date -Format 'HH:mm:ss') $m" | Out-File -Append -Encoding utf8 $log }

# 늦게 켜진 PC 가 다음 날 아침에 '오늘 글'을 올리지 않도록 저녁 시간에만
$h = (Get-Date).Hour
if ($h -lt 20 -or $h -ge 21) { Write-Log "저녁 시간이 아니라($h 시) 건너뜀 — Actions 가 대신 올림"; exit 0 }

$node = 'C:\nvm4w\nodejs\node.exe'; if (-not (Test-Path $node)) { $node = 'node' }
$gh = 'C:\Program Files\GitHub CLI\gh.exe'
$repo = 'igeo-ulmangyo/ulmangyo'
$cred = @('-c', 'credential.helper=', '-c', "credential.helper=!'C:/Program Files/GitHub CLI/gh.exe' auth git-credential") # PS 5.1 은 인수 속 큰따옴표를 지움 → 작은따옴표 (12/8)
[Console]::OutputEncoding = [Text.Encoding]::UTF8

git @cred pull --rebase -q 2>&1 | ForEach-Object { Write-Log "git: $_" }

$auto = (& $gh variable get AUTO_PUBLISH -R $repo 2>$null)
$envFile = Join-Path $root '.env'
$tiktokBefore = (Select-String -Path $envFile -Pattern '^TIKTOK_REFRESH_TOKEN=' | Select-Object -First 1).Line

& $node src/cli.mjs stats 2>&1 | ForEach-Object { Write-Log $_ }
& $node src/cli.mjs prices 2>&1 | ForEach-Object { Write-Log $_ }  # ⑧ 최저가 갱신용 가격 기록
if ($auto -eq 'true') { & $node src/cli.mjs auto --publish 2>&1 | ForEach-Object { Write-Log $_ } }
else { Write-Log 'AUTO_PUBLISH 꺼짐 → 미리보기만'; & $node src/cli.mjs auto 2>&1 | ForEach-Object { Write-Log $_ } }

# TikTok refresh token 이 바뀌었으면(.env 에 저장됨) Actions 시크릿도 맞춘다 — 값은 로그에 안 남김
$tiktokAfter = (Select-String -Path $envFile -Pattern '^TIKTOK_REFRESH_TOKEN=' | Select-Object -First 1).Line
if ($tiktokAfter -and $tiktokAfter -ne $tiktokBefore) {
  & $gh secret set TIKTOK_REFRESH_TOKEN -R $repo --body $tiktokAfter.Substring('TIKTOK_REFRESH_TOKEN='.Length).Trim()
  Write-Log 'TIKTOK_REFRESH_TOKEN 시크릿 갱신'
}

# 게시 기록·링크 페이지·블로그 저장 (Actions 와 같은 방식)
if (git status --porcelain data docs) {
  git add data docs
  git -c user.name=igeo-ulmangyo -c user.email=364757538+igeo-ulmangyo@users.noreply.github.com commit -q -m "게시 기록 $(Get-Date -Format 'yyyy-MM-dd') (로컬)"
  git @cred pull --rebase -q 2>&1 | ForEach-Object { Write-Log "git: $_" }
  git @cred push -q 2>&1 | ForEach-Object { Write-Log "git: $_" }
  Write-Log '기록 push'
}
Write-Log '끝'
