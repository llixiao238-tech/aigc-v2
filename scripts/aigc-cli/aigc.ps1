$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bundledNode = Join-Path $scriptDir '..\..\node\node-v20.18.0-win-x64\node.exe'
$entry = Join-Path $scriptDir 'bin\aigc.mjs'
if (Test-Path $bundledNode) {
  & $bundledNode $entry @args
} else {
  & node $entry @args
}
exit $LASTEXITCODE
