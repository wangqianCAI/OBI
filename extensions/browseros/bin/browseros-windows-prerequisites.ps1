$ErrorActionPreference = "Stop"
Set-StrictMode -Version 2.0

$requiredNodeVersion = [Version]"22.16.0"
$nodeDistributionBaseUrl = "https://nodejs.org/dist/latest-v22.x"
$browserOSInstallerUrl = "https://files.browseros.com/download/BrowserOS_installer.exe"
$browserOSPublisher = "Felafax, Inc."
$requiredBrowserOSChecks = @(
    "BrowserOS browser executable",
    "BrowserOS browser runtime dependencies",
    "BrowserOS server command",
    "BrowserOS resources directory"
)

$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\..\.."))
$nodeBootstrapPath = Join-Path $PSScriptRoot "browseros-windows-bootstrap.mjs"
$managerPath = Join-Path $PSScriptRoot "browseros-shop-manager.mjs"
$localAppData = [Environment]::GetFolderPath("LocalApplicationData")
if ([string]::IsNullOrWhiteSpace($localAppData)) {
    $localAppData = Join-Path ([Environment]::GetFolderPath("UserProfile")) ".openclaw"
}
$managedRoot = Join-Path $localAppData "OpenClaw\browseros-bootstrap"

function Write-Step {
    param([string]$Message)
    Write-Host "[BrowserOS] $Message"
}

function Test-SupportedNodeVersion {
    param([string]$Version)

    try {
        return ([Version]$Version -ge $requiredNodeVersion)
    } catch {
        return $false
    }
}

function Get-NodeInfo {
    param([string]$Executable)

    if ([string]::IsNullOrWhiteSpace($Executable) -or -not (Test-Path -LiteralPath $Executable -PathType Leaf)) {
        return $null
    }
    try {
        $versionOutput = @(& $Executable -p "process.versions.node" 2>$null)
        $nodeExitCode = $LASTEXITCODE
        $version = ([string]$versionOutput[0]).Trim()
        if ($nodeExitCode -ne 0 -or -not (Test-SupportedNodeVersion -Version $version)) {
            return $null
        }
        return [pscustomobject]@{ Path = (Resolve-Path -LiteralPath $Executable).Path; Version = $version }
    } catch {
        return $null
    }
}

function Find-SupportedNode {
    $candidates = New-Object System.Collections.Generic.List[string]
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($null -ne $nodeCommand) {
        $candidates.Add($nodeCommand.Source)
    }
    if (Test-Path -LiteralPath $managedRoot -PathType Container) {
        Get-ChildItem -LiteralPath $managedRoot -Directory -Filter "node-v*-win-*" |
            Sort-Object LastWriteTimeUtc -Descending |
            ForEach-Object { $candidates.Add((Join-Path $_.FullName "node.exe")) }
    }

    foreach ($candidate in $candidates | Select-Object -Unique) {
        $nodeInfo = Get-NodeInfo -Executable $candidate
        if ($null -ne $nodeInfo) {
            return $nodeInfo
        }
    }
    return $null
}

function Get-WindowsNodeArchitecture {
    $architecture = if ([string]::IsNullOrWhiteSpace($env:PROCESSOR_ARCHITEW6432)) {
        $env:PROCESSOR_ARCHITECTURE
    } else {
        $env:PROCESSOR_ARCHITEW6432
    }
    if ($architecture -eq "ARM64") {
        return "arm64"
    }
    if ($architecture -eq "AMD64") {
        return "x64"
    }
    throw "Node.js bootstrap supports 64-bit Windows only; detected architecture: $architecture"
}

function Install-ManagedNode {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $architecture = Get-WindowsNodeArchitecture
    Write-Step "Downloading the current Node.js 22 runtime for Windows $architecture..."

    $manifest = (Invoke-WebRequest -UseBasicParsing -Uri "$nodeDistributionBaseUrl/SHASUMS256.txt").Content
    $pattern = "(?m)^([a-fA-F0-9]{64})\s+(node-v([0-9.]+)-win-$architecture\.zip)$"
    $match = [regex]::Match($manifest, $pattern)
    if (-not $match.Success) {
        throw "Node.js checksum manifest does not contain a Windows $architecture ZIP"
    }

    $expectedHash = $match.Groups[1].Value.ToUpperInvariant()
    $archiveName = $match.Groups[2].Value
    $version = $match.Groups[3].Value
    if (-not (Test-SupportedNodeVersion -Version $version)) {
        throw "Node.js download resolved to unsupported version $version"
    }

    $temporaryRoot = Join-Path ([IO.Path]::GetTempPath()) ("openclaw-browseros-node-" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $temporaryRoot | Out-Null
    try {
        $archivePath = Join-Path $temporaryRoot $archiveName
        Invoke-WebRequest -UseBasicParsing -Uri "$nodeDistributionBaseUrl/$archiveName" -OutFile $archivePath
        $actualHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archivePath).Hash
        if ($actualHash -ne $expectedHash) {
            throw "Node.js archive checksum mismatch"
        }

        Expand-Archive -LiteralPath $archivePath -DestinationPath $temporaryRoot
        $extractedName = [IO.Path]::GetFileNameWithoutExtension($archiveName)
        $extractedPath = Join-Path $temporaryRoot $extractedName
        $nodeInfo = Get-NodeInfo -Executable (Join-Path $extractedPath "node.exe")
        if ($null -eq $nodeInfo) {
            throw "Downloaded Node.js runtime did not pass the version check"
        }

        New-Item -ItemType Directory -Path $managedRoot -Force | Out-Null
        $installPath = Join-Path $managedRoot $extractedName
        if (-not (Test-Path -LiteralPath $installPath)) {
            Move-Item -LiteralPath $extractedPath -Destination $installPath
        }
        $installedNode = Get-NodeInfo -Executable (Join-Path $installPath "node.exe")
        if ($null -eq $installedNode) {
            throw "Node.js runtime installation could not be verified"
        }
        Write-Step "Installed local Node.js $($installedNode.Version)."
        return $installedNode
    } finally {
        if (Test-Path -LiteralPath $temporaryRoot) {
            Remove-Item -LiteralPath $temporaryRoot -Recurse -Force
        }
    }
}

function Get-ForwardedDoctorArguments {
    param([string[]]$Arguments)

    $forwarded = New-Object System.Collections.Generic.List[string]
    $names = @("--state", "--browser-exe", "--server-command", "--resources-dir")
    for ($index = 0; $index -lt $Arguments.Count; $index += 1) {
        $argument = $Arguments[$index]
        $matchedName = $names | Where-Object { $argument -eq $_ } | Select-Object -First 1
        if ($null -ne $matchedName -and $index + 1 -lt $Arguments.Count) {
            $forwarded.Add($argument)
            $forwarded.Add($Arguments[$index + 1])
            $index += 1
            continue
        }
        if ($names | Where-Object { $argument.StartsWith("$_=") }) {
            $forwarded.Add($argument)
        }
    }
    return $forwarded.ToArray()
}

function Get-BrowserOSInstallReport {
    param(
        [string]$NodeExecutable,
        [string[]]$BootstrapArguments
    )

    $doctorArguments = New-Object System.Collections.Generic.List[string]
    $doctorArguments.Add($managerPath)
    $doctorArguments.Add("doctor")
    $doctorArguments.Add("--json")
    foreach ($argument in Get-ForwardedDoctorArguments -Arguments $BootstrapArguments) {
        $doctorArguments.Add($argument)
    }

    try {
        $raw = (& $NodeExecutable $doctorArguments.ToArray() 2>$null | Out-String)
        $report = $raw | ConvertFrom-Json
        $blockingChecks = @($report.checks | Where-Object {
            $requiredBrowserOSChecks -contains $_.name -and $_.ok -ne $true
        })
        return [pscustomobject]@{ Ready = ($blockingChecks.Count -eq 0); Checks = $blockingChecks }
    } catch {
        return [pscustomobject]@{
            Ready = $false
            Checks = @([pscustomobject]@{ name = "BrowserOS installation"; detail = $_.Exception.Message })
        }
    }
}

function Install-BrowserOS {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $temporaryRoot = Join-Path ([IO.Path]::GetTempPath()) ("openclaw-browseros-installer-" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $temporaryRoot | Out-Null
    try {
        $installerPath = Join-Path $temporaryRoot "BrowserOS_installer.exe"
        Write-Step "Downloading BrowserOS from its official Windows distribution..."
        Invoke-WebRequest -UseBasicParsing -Uri $browserOSInstallerUrl -OutFile $installerPath

        $signature = Get-AuthenticodeSignature -LiteralPath $installerPath
        $publisher = if ($null -eq $signature.SignerCertificate) { "" } else { $signature.SignerCertificate.Subject }
        if ($signature.Status -ne "Valid" -or -not $publisher.Contains($browserOSPublisher)) {
            throw "BrowserOS installer signature verification failed"
        }
        $description = (Get-Item -LiteralPath $installerPath).VersionInfo.FileDescription
        if ($description -ne "BrowserOS Installer") {
            throw "Downloaded file is not the expected BrowserOS installer"
        }

        Write-Step "Installing signed BrowserOS package from $browserOSPublisher..."
        $process = Start-Process -FilePath $installerPath -Wait -PassThru
        if ($process.ExitCode -ne 0) {
            throw "BrowserOS installer exited with code $($process.ExitCode)"
        }
    } finally {
        if (Test-Path -LiteralPath $temporaryRoot) {
            Remove-Item -LiteralPath $temporaryRoot -Recurse -Force
        }
    }
}

function Format-BrowserOSFailures {
    param($Checks)
    return (@($Checks | ForEach-Object { "$($_.name): $($_.detail)" }) -join "; ")
}

$bootstrapArguments = New-Object System.Collections.Generic.List[string]
$skipPrerequisites = $false
$dryRun = $false
foreach ($argument in @($args)) {
    if ($argument -eq "--skip-prerequisites") {
        $skipPrerequisites = $true
    } elseif ($argument -eq "--prerequisites-dry-run") {
        $dryRun = $true
    } else {
        $bootstrapArguments.Add([string]$argument)
    }
}

$helpRequested = @($bootstrapArguments | Where-Object { $_ -eq "--help" -or $_ -eq "-h" }).Count -gt 0
$nodeInfo = Find-SupportedNode

if ($dryRun) {
    Write-Step "Prerequisite dry run; no downloads or installations will run."
    Write-Step "Node.js source: $nodeDistributionBaseUrl (official SHA-256 manifest)."
    Write-Step "BrowserOS source: $browserOSInstallerUrl (Authenticode publisher: $browserOSPublisher)."
    if ($null -eq $nodeInfo) {
        Write-Step "Node.js: missing or older than $requiredNodeVersion; local installation planned."
        Write-Step "BrowserOS: detection will run after Node.js is available."
    } else {
        Write-Step "Node.js: $($nodeInfo.Version) at $($nodeInfo.Path)."
        $report = Get-BrowserOSInstallReport -NodeExecutable $nodeInfo.Path -BootstrapArguments $bootstrapArguments.ToArray()
        if ($report.Ready) {
            Write-Step "BrowserOS: installation is ready."
        } else {
            Write-Step "BrowserOS: signed installer execution planned ($((Format-BrowserOSFailures -Checks $report.Checks)))."
        }
    }
    exit 0
}

if ($helpRequested) {
    if ($null -eq $nodeInfo) {
        Write-Host "Usage: start-browseros.cmd [options]"
        Write-Host ""
        Write-Host "Run without --help to install Node.js and BrowserOS automatically."
        Write-Host "  --skip-prerequisites      Do not auto-install Node.js or BrowserOS."
        Write-Host "  --prerequisites-dry-run   Show prerequisite actions without installing."
        exit 0
    }
} elseif (-not $skipPrerequisites) {
    if ($null -eq $nodeInfo) {
        $nodeInfo = Install-ManagedNode
    } else {
        Write-Step "Using Node.js $($nodeInfo.Version)."
    }

    $env:Path = "$(Split-Path -Parent $nodeInfo.Path);$env:Path"
    $browserOSReport = Get-BrowserOSInstallReport -NodeExecutable $nodeInfo.Path -BootstrapArguments $bootstrapArguments.ToArray()
    if (-not $browserOSReport.Ready) {
        Write-Step "BrowserOS is missing or incomplete: $(Format-BrowserOSFailures -Checks $browserOSReport.Checks)"
        Install-BrowserOS
        $browserOSReport = Get-BrowserOSInstallReport -NodeExecutable $nodeInfo.Path -BootstrapArguments $bootstrapArguments.ToArray()
        if (-not $browserOSReport.Ready) {
            throw "BrowserOS installation completed but verification failed: $(Format-BrowserOSFailures -Checks $browserOSReport.Checks)"
        }
        Write-Step "BrowserOS installation verified."
    } else {
        Write-Step "Using existing BrowserOS installation."
    }
}

if ($null -eq $nodeInfo) {
    throw "Node.js 22.16 or newer is required; remove --skip-prerequisites or install Node.js"
}
$env:Path = "$(Split-Path -Parent $nodeInfo.Path);$env:Path"
& $nodeInfo.Path $nodeBootstrapPath @($bootstrapArguments.ToArray())
exit $LASTEXITCODE
