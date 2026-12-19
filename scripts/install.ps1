# StarDesk 安装 / 更新（Windows PowerShell）
#   irm https://raw.githubusercontent.com/xzghua/stardesk/master/scripts/install.ps1 | iex
# 下载最新 Release 的安装包，解压到 %USERPROFILE%\StarDesk（可用环境变量 STARDESK_DIR 改位置）。
$ErrorActionPreference = 'Stop'
$Repo = 'xzghua/stardesk'
$Dir = if ($env:STARDESK_DIR) { $env:STARDESK_DIR } else { Join-Path $HOME 'StarDesk' }

# 最新版本：跟随 /releases/latest 的跳转（不占 GitHub API 次数）
$resp = Invoke-WebRequest -Uri "https://github.com/${Repo}/releases/latest" -UseBasicParsing -MaximumRedirection 5
$url = $resp.BaseResponse.ResponseUri.AbsoluteUri
if (-not $url) { $url = $resp.BaseResponse.RequestMessage.RequestUri.AbsoluteUri }
$Tag = ($url -split '/')[-1]
if (-not $Tag.StartsWith('v')) { throw "没找到最新版本（${url}）" }
$Ver = $Tag.Substring(1)

$manifest = Join-Path $Dir 'manifest.json'
if (Test-Path $Dir) {
  if (-not (Test-Path $manifest) -or -not (Select-String -Path $manifest -Pattern '"StarDesk' -Quiet)) {
    throw "${Dir} 已存在但不是 StarDesk 的文件夹，请设置 STARDESK_DIR 换个位置"
  }
  $old = (Get-Content $manifest -Raw | ConvertFrom-Json).version
  if ($old -eq $Ver) { Write-Host "✓ 已经是最新版本 v${Ver}（${Dir}）"; return }
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("stardesk-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  Write-Host "↓ 下载 StarDesk v$Ver …"
  $zip = Join-Path $tmp 'stardesk.zip'
  Invoke-WebRequest -Uri "https://github.com/${Repo}/releases/download/${Tag}/stardesk-${Ver}-chrome.zip" -OutFile $zip -UseBasicParsing
  $new = Join-Path $tmp 'new'
  Expand-Archive -Path $zip -DestinationPath $new
  if (-not (Test-Path (Join-Path $new 'manifest.json'))) { throw '安装包内容不对' }
  $existed = Test-Path $Dir
  if ($existed) { Remove-Item -Recurse -Force $Dir }
  New-Item -ItemType Directory -Force -Path (Split-Path $Dir) | Out-Null
  Move-Item $new $Dir
  if ($existed) {
    Write-Host "✓ 已更新到 v${Ver}：${Dir}"
    Write-Host '  回到浏览器，在 StarDesk 的更新提示里点「重新加载插件」（或在扩展管理页点刷新）。'
  } else {
    Write-Host "✓ 已安装 v${Ver}：${Dir}"
    Write-Host "  接下来：打开 chrome://extensions（Edge：edge://extensions）→ 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 ${Dir}"
  }
} finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
