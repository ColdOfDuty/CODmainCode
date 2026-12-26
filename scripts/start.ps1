# PowerShell 7. Run from any directory. Existing listeners are never stopped.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
function Invoke-CodCommand {
    param([string]$Program,[string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
function Wait-CodEndpoint {
    param([string]$Url,[int]$Timeout=100)
    $until = (Get-Date).AddSeconds($Timeout)
    do {
        try {
            $response = Invoke-WebRequest -Uri $Url -TimeoutSec 3 -UseBasicParsing
            if ($response.StatusCode -eq 200) { return }
        } catch {}
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $until)
    throw "Timeout $Url - see startup logs in $root"
}
foreach ($program in 'docker','java','mvn.cmd','node','npm.cmd') {
    Get-Command $program -ErrorAction Stop | Out-Null
}
if (Test-Path -LiteralPath '.env') {
    foreach ($line in Get-Content -LiteralPath '.env') {
        if ($line -match '^(COD_[A-Z_]+)=(.*)$') {
            [Environment]::SetEnvironmentVariable($Matches[1],$Matches[2],'Process')
        }
    }
}
foreach ($port in 8080,5173) {
    if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $port) {
        throw "Port $port is in use. Check http://127.0.0.1:5173 and existing services first."
    }
}
foreach ($dir in 'simulator','frontend') {
    Invoke-CodCommand 'npm.cmd' @('--prefix',$dir,'ci','--no-audit','--no-fund')
}
Invoke-CodCommand 'docker' @('compose','up','-d','--wait','--wait-timeout','200')
Invoke-CodCommand 'mvn.cmd' @('-f','backend/pom.xml','-ntp','package')
$api = Start-Process -FilePath 'java' -ArgumentList '-jar','backend/target/coldchain-api-0.1.0-SNAPSHOT.jar' -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput "$root/api.log" -RedirectStandardError "$root/api-error.log"
Write-Host "Java launcher PID $($api.Id)"
Wait-CodEndpoint 'http://127.0.0.1:8080/actuator/health'
$web = Start-Process -FilePath 'node' -ArgumentList 'node_modules/vite/bin/vite.js' -WorkingDirectory "$root/frontend" -WindowStyle Hidden -PassThru -RedirectStandardOutput "$root/web.log" -RedirectStandardError "$root/web-error.log"
Write-Host "Vite PID $($web.Id)"
Wait-CodEndpoint 'http://127.0.0.1:5173'
Get-NetTCPConnection -State Listen -LocalPort 8080,5173 -ErrorAction SilentlyContinue |
    Select-Object LocalAddress,LocalPort,OwningProcess | Format-Table
Write-Host 'Open http://127.0.0.1:5173 and run node simulator/device.js normal mqtt all'
