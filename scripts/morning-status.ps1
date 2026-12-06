# 매일 아침 9시 현황 (Windows 작업 스케줄러 'ulmangyo-status' 가 실행). 저장소에는 안 올리고 로컬에만 저장한다.
# 결과: reports\status-YYYY-MM-DD.txt (git 제외) + 윈도우 알림 (누르면 파일이 열림)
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

# 알림 문구: 문제 개수 + 최근 글 반응 한 줄
$bad = ([regex]::Matches($out, '❌')).Count
$warn = ([regex]::Matches($out, '⚠️')).Count
$line = ($out -split "`n" | Where-Object { $_ -match '^- \d{4}-\d\d-\d\d ' } | Select-Object -First 1)
if ($line) { $line = $line.Trim().Substring(2) } else { $line = '최근 7일 글 없음' }
$head = if ($bad) { "❌ 문제 $bad 건" } elseif ($warn) { "⚠️ 확인할 것 $warn 건" } else { '✅ 모두 정상' }

$esc = { param($s) [Security.SecurityElement]::Escape($s) }
$uri = ([Uri]$file).AbsoluteUri
$xml = @"
<toast activationType="protocol" launch="$uri">
  <visual><binding template="ToastGeneric">
    <text>이거 얼만교 현황 · $(& $esc $head)</text>
    <text>$(& $esc $line)</text>
    <text>눌러서 전체 보기</text>
  </binding></visual>
</toast>
"@
try {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime] | Out-Null
  $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
  $doc.LoadXml($xml)
  $app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($doc))
} catch {
  Start-Process notepad.exe $file  # 알림이 안 되면 파일을 바로 연다
}
