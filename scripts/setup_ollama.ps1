<#
.SYNOPSIS
    Checks local Ollama installation, running daemon, required embedding model,
    and recommends an appropriate chat model based on system RAM.
.PARAMETER Pull
    Pulls missing required models (all-minilm + RAM-matched chat model).
#>
param(
    [switch]$Pull
)

$ErrorActionPreference = "Stop"

Write-Host "Axiom Local Ollama Setup Check" -ForegroundColor Cyan
Write-Host "------------------------------"

$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollamaCmd) {
    Write-Host "ERROR: Ollama CLI was not found in PATH." -ForegroundColor Red
    Write-Host "Install Ollama from https://ollama.com and re-run this script."
    exit 1
}

Write-Host "Ollama binary: $($ollamaCmd.Source)"

# Detect total system RAM
$totalRamGb = 8.0
try {
    $cs = Get-CimInstance -ClassName Win32_ComputerSystem
    $totalRamGb = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
} catch {
    Write-Host "WARN: Could not detect system RAM; assuming 8.0 GB." -ForegroundColor Yellow
}

if ($totalRamGb -ge 16.0) {
    $recommendedChat = "qwen2.5-coder:7b"
} elseif ($totalRamGb -ge 8.0) {
    $recommendedChat = "llama3.2:3b"
} else {
    $recommendedChat = "gemma2:2b"
}

$embeddingModel = "all-minilm"
Write-Host "Detected RAM: $totalRamGb GB"
Write-Host "Required embedding model: $embeddingModel"
Write-Host "Recommended chat model:   $recommendedChat"

# Check if Ollama daemon responds
$ollamaUrl = if ($env:OLLAMA_BASE_URL) { $env:OLLAMA_BASE_URL.TrimEnd("/") } else { "http://127.0.0.1:11434" }
$tags = $null
try {
    $tags = Invoke-RestMethod -Uri "$ollamaUrl/api/tags" -Method Get -TimeoutSec 4
} catch {
    Write-Host "WARN: Ollama daemon is not responding at $ollamaUrl." -ForegroundColor Yellow
    Write-Host "Start it with: ollama serve"
    exit 1
}

$installedNames = @()
if ($tags -and $tags.models) {
    $installedNames = $tags.models | ForEach-Object { $_.name }
}

Write-Host "Installed models: $(if ($installedNames.Count -gt 0) { $installedNames -join ', ' } else { '(none)' })"

$required = @($embeddingModel, $recommendedChat)
$missing = @()
foreach ($model in $required) {
    $found = $installedNames | Where-Object { $_ -eq $model -or $_ -like "$model`:*" }
    if (-not $found) {
        $missing += $model
    }
}

if ($missing.Count -eq 0) {
    Write-Host "OK: All recommended local models are installed." -ForegroundColor Green
    exit 0
}

Write-Host "Missing models: $($missing -join ', ')" -ForegroundColor Yellow
if ($Pull) {
    foreach ($model in $missing) {
        Write-Host "Pulling $model ..." -ForegroundColor Cyan
        & ollama pull $model
        if ($LASTEXITCODE -ne 0) {
            Write-Host "ERROR: Failed to pull $model." -ForegroundColor Red
            exit $LASTEXITCODE
        }
    }
    Write-Host "OK: Missing models pulled successfully." -ForegroundColor Green
} else {
    Write-Host "Re-run with -Pull to download missing models automatically:"
    Write-Host "  powershell -ExecutionPolicy Bypass -File scripts/setup_ollama.ps1 -Pull"
}
