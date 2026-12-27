<#
.SYNOPSIS
Turns a PDF of printed sheet music into the two files Gakufu opens.

.DESCRIPTION
Runs Audiveris, a free program that reads printed music. Run it from
PowerShell, in the folder that holds this script and the PDF:

  powershell -ExecutionPolicy Bypass -File convert.ps1 song.pdf
      writes song.mxl and song.omr beside song.pdf

  powershell -ExecutionPolicy Bypass -File convert.ps1 -Uninstall
      removes everything this script downloaded

A picture (PNG, JPEG, or TIFF) works too. To use an Audiveris that is
somewhere unusual, put the path of its program in the AUDIVERIS environment
variable. The README beside this script, at
https://github.com/stdlo/gakufu/tree/main/tools/pdf-to-score, says more.

.NOTES
This script has never run on Windows. What has been run is all of it but two
steps, with PowerShell 7 on Linux. The two steps are the ones only Windows can
do: `msiexec` unpacking Audiveris, and Audiveris.exe itself. Windows
PowerShell 5.1, which `powershell` starts, has not run it either.
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][string]$File,
    [switch]$Uninstall
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

# A failure with a sentence for the user.
function Stop-Script([string]$Sentence) {
    throw [System.OperationCanceledException]::new($Sentence)
}

# Everything this script downloads or keeps is in this one folder.
function Get-OwnFolder {
    $local = $env:LOCALAPPDATA
    if (-not $local -or -not [System.IO.Path]::IsPathRooted($local)) {
        Stop-Script 'LOCALAPPDATA does not name a folder, so there is nowhere to install.'
    }
    Join-Path $local 'gakufu-pdf-to-score'
}

# Deletes a folder, if it is this script's own folder or inside it.
function Remove-Own([string]$Path) {
    $inside = $folder + [System.IO.Path]::DirectorySeparatorChar
    $full = [System.IO.Path]::GetFullPath($Path)
    if ($full -ne $folder -and -not $full.StartsWith($inside, 'OrdinalIgnoreCase')) {
        Stop-Script "Not deleting ${Path}: it is outside $folder."
    }
    if (Test-Path -LiteralPath $full) {
        Remove-Item -LiteralPath $full -Recurse -Force
    }
}

# --- Installing ---

function Save-Download([string]$Address, [string]$Sha256, [string]$Path) {
    Write-Host "Downloading $Address"
    # Its progress bar makes Windows PowerShell download many times slower.
    $ProgressPreference = 'SilentlyContinue'
    try {
        Invoke-WebRequest -Uri $Address -OutFile $Path -UseBasicParsing
    } catch {
        Stop-Script "The download failed: $($_.Exception.Message)"
    }
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Sha256) {
        Stop-Script "The download is not the file it should be, so it was thrown away: $Address"
    }
}

function Find-Program([string]$Under) {
    Get-ChildItem -LiteralPath $Under -Recurse -Filter 'Audiveris.exe' |
        Select-Object -First 1 -ExpandProperty FullName
}

# The Audiveris to run, or nothing when there is none.
function Find-Engine {
    if ($env:AUDIVERIS) {
        if (-not (Test-Path -LiteralPath $env:AUDIVERIS -PathType Leaf)) {
            Stop-Script "AUDIVERIS names no program: $env:AUDIVERIS"
        }
        return $env:AUDIVERIS
    }
    if (Test-Path -LiteralPath $engineFolder) {
        return Find-Program $engineFolder
    }
    # Where the installer and winget put it.
    if ($env:ProgramFiles) {
        $installed = Join-Path $env:ProgramFiles 'Audiveris\Audiveris.exe'
        if (Test-Path -LiteralPath $installed) { return $installed }
    }
}

# Unpacks the installer into this script's folder, as `msiexec /a` does,
# rather than running it, which would need an administrator. Of the two for
# Windows, this is the one whose program writes to the console.
function Install-Engine {
    $package = Join-Path $work 'audiveris.msi'
    Save-Download `
        'https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-windowsConsole-x86_64.msi' `
        '5f1b4e96a12c53c7da426814b76e599363c4181e291855996e0a6878dda95f71' `
        $package
    Write-Host 'Unpacking it'
    $unpacked = Join-Path $work 'engine'
    $msiexec = Start-Process -FilePath 'msiexec.exe' -Wait -PassThru `
        -ArgumentList "/a `"$package`" /qn TARGETDIR=`"$unpacked`""
    if ($msiexec.ExitCode -ne 0 -or
        -not (Test-Path -LiteralPath $unpacked) -or
        -not (Find-Program $unpacked)) {
        Stop-Script ("Windows did not unpack Audiveris (msiexec said $($msiexec.ExitCode)). " +
            "Install it yourself with this, then run this script again:`n`n" +
            '  winget install audiveris.org.Audiveris')
    }
    Move-Item -LiteralPath $unpacked -Destination $engineFolder
    Find-Program $engineFolder
}

# Without this file Audiveris reads no titles or lyrics, and doesn't say so.
# It needs the one of this version, not a newer one.
function Install-Language {
    $download = Join-Path $work 'eng.traineddata'
    Save-Download `
        'https://github.com/tesseract-ocr/tessdata/raw/4.1.0/eng.traineddata' `
        'daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047' `
        $download
    [void](New-Item -ItemType Directory -Force -Path (Split-Path $language))
    Move-Item -LiteralPath $download -Destination $language
}

# Prints what is about to be downloaded, before any of it is.
function Show-Plan([bool]$NeedsEngine, [bool]$NeedsLanguage) {
    if (-not ($NeedsEngine -or $NeedsLanguage)) { return }
    Write-Host "Reading music needs these, once. They go into ${folder}:"
    if ($NeedsEngine) {
        Write-Host '- Audiveris 5.11.0 (85 MB), from github.com/Audiveris/audiveris'
        Write-Host '  Audiveris is free software under the AGPL 3.0 licence.'
    }
    if ($NeedsLanguage) {
        Write-Host '- English for its text recognition (23 MB), from github.com/tesseract-ocr/tessdata'
    }
}

# --- Converting ---

# Runs Audiveris on one file, whose results it writes beside it. Its settings
# and logs go in this script's folder too.
function Invoke-Engine([string]$Engine, [string]$InputFile) {
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = $Engine
    # Left on, that constant takes an indented line of music for the start of
    # another piece.
    $start.Arguments = '-batch -export ' +
        '-constant org.audiveris.omr.sheet.ProcessingSwitches.indentations=false ' +
        "-output `"$work`" -- `"$InputFile`""
    $start.UseShellExecute = $false
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.EnvironmentVariables['APPDATA'] = $engineHome
    $start.EnvironmentVariables['TESSDATA_PREFIX'] = Split-Path $language
    # Java reads this itself, and takes the inner quotes away.
    $start.EnvironmentVariables['JAVA_TOOL_OPTIONS'] = "`"-Duser.home=$engineHome`""

    $process = [System.Diagnostics.Process]::Start($start)
    try {
        $errors = $process.StandardError.ReadToEndAsync()
        while ($null -ne ($line = $process.StandardOutput.ReadLine())) {
            Add-Content -LiteralPath $log -Value $line -Encoding UTF8
            if ($line -match '\| (\d+) sheets? in ') {
                Write-Host "  $($Matches[1]) page(s) to read"
            } elseif ($line -match '\| End of Stub#(\d+)') {
                Write-Host "  page $($Matches[1]) done"
            }
        }
        $process.WaitForExit()
        Add-Content -LiteralPath $log -Value $errors.Result -Encoding UTF8
    } finally {
        if (-not $process.HasExited) { $process.Kill() }
    }
}

function Get-FailureSentence {
    $text = (Get-Content -LiteralPath $log -Encoding UTF8) -join "`n"
    switch -Regex ($text) {
        'InvalidPasswordException' {
            return 'The PDF is locked with a password. Save a copy without one and convert that.'
        }
        'Cannot find a loader' {
            return 'The file could not be opened. It may be damaged: save it again as a PDF.'
        }
        'OutOfMemoryError' {
            return 'Audiveris ran out of memory. Split the PDF and convert fewer pages at a time.'
        }
        'Too large image' {
            return 'The pages are too large to read. Scan them at 300 dots an inch.'
        }
        'No system found|flagged as invalid|too low interline' {
            return 'No music was found on the pages. They may be text, handwriting, or too blurred.'
        }
    }
    "Audiveris stopped before it had read the music. All it said is in $log"
}

# Audiveris's exit code doesn't tell success, only an .mxl file does.
function Get-Score {
    Get-ChildItem -LiteralPath $work -Filter 'input*.mxl' | Sort-Object Name
}

# A page without music in between makes the music on each side a piece of its
# own, in its own file: input.mvt1.mxl, input.mvt2.mxl, and so on.
function Move-Result([string]$Target) {
    Move-Item -LiteralPath (Join-Path $work 'input.omr') -Destination "$Target.omr"
    $scores = @(Get-Score)
    Write-Host ''
    if ($scores.Count -eq 1) {
        Move-Item -LiteralPath $scores[0].FullName -Destination "$Target.mxl"
        Write-Host 'Done. In Gakufu, press "Open a file" and choose both of these at once:'
        Write-Host "  $Target.mxl"
    } else {
        Write-Host "Done. The pages hold $($scores.Count) pieces. In Gakufu, press `"Open a file`" and choose"
        Write-Host 'one piece at a time, each together with the .omr file:'
        foreach ($score in $scores) {
            $piece = "$Target.piece" + ($score.Name -replace '^input\.mvt')
            Move-Item -LiteralPath $score.FullName -Destination $piece
            Write-Host "  $piece"
        }
    }
    Write-Host "  $Target.omr"
}

function Convert-Score([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        Stop-Script "There is no file $Path."
    }
    $source = Get-Item -LiteralPath $Path
    $kind = $source.Extension.ToLowerInvariant()
    if ('.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff' -notcontains $kind) {
        Stop-Script "This converts a PDF, PNG, JPEG, or TIFF, not $Path."
    }
    $target = Join-Path $source.DirectoryName $source.BaseName
    foreach ($made in "$target.mxl", "$target.omr", "$target.piece1.mxl") {
        if (Test-Path -LiteralPath $made) {
            Stop-Script "$made is already there. Move or rename it, then run this again."
        }
    }

    [void](New-Item -ItemType Directory -Force -Path $engineHome, $work)
    $engine = Find-Engine
    $needsLanguage = -not (Test-Path -LiteralPath $language)
    Show-Plan (-not $engine) $needsLanguage
    if (-not $engine) { $engine = Install-Engine }
    if ($needsLanguage) { Install-Language }

    Write-Host "Reading $Path with $engine"
    [void](New-Item -ItemType File -Force -Path $log)
    # Its own name for the file, as Audiveris shortens some names.
    $copy = Join-Path $work "input$kind"
    Copy-Item -LiteralPath $source.FullName -Destination $copy
    Invoke-Engine $engine $copy
    $project = Join-Path $work 'input.omr'
    if (-not (Test-Path -LiteralPath $project)) { Stop-Script (Get-FailureSentence) }
    # A page without music keeps all the others from being exported. By now
    # the project file has it marked, and a second run exports the rest.
    if (-not (Get-Score)) { Invoke-Engine $engine $project }
    if (-not (Get-Score)) { Stop-Script (Get-FailureSentence) }
    Move-Result $target
}

try {
    if (-not $File -and -not $Uninstall) {
        Get-Help $PSCommandPath | Out-String | Write-Host
        exit 0
    }
    $folder = Get-OwnFolder
    if ($Uninstall) {
        if (-not (Test-Path -LiteralPath $folder)) {
            Stop-Script "There is nothing to remove: $folder does not exist."
        }
        Remove-Own $folder
        Write-Host "Removed $folder. Your PDFs and scores are untouched."
        exit 0
    }
    $engineFolder = Join-Path $folder 'engine'
    $engineHome = Join-Path $folder 'home'
    $language = Join-Path (Join-Path $folder 'tessdata') 'eng.traineddata'
    $log = Join-Path $folder 'last-run.log'
    $work = Join-Path $folder "work-$PID"
    # Windows PowerShell may start with older ones that GitHub refuses.
    [Net.ServicePointManager]::SecurityProtocol =
        [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    try {
        Convert-Score $File
    } finally {
        Remove-Own $work
    }
} catch [System.OperationCanceledException] {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
