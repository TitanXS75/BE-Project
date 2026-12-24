<#
.SYNOPSIS
    Checks local RapidOCR (PP-OCRv4 mobile ONNX) setup and optionally downloads
    the lightweight ~13-15 MB model bundle for 100% air-gapped execution.
.PARAMETER Download
    Downloads missing ONNX model weights and dictionary into TargetDir.
.PARAMETER TargetDir
    Destination folder for offline OCR models. Defaults to
    $env:APPDATA\smart-learning\models\ocr (or AXIOM_OCR_MODELS_DIR if set).
#>
param(
    [switch]$Download,
    [string]$TargetDir = ""
)

$ErrorActionPreference = "Stop"

Write-Host "Axiom Offline OCR Setup Check (RapidOCR ONNX)" -ForegroundColor Cyan
Write-Host "-----------------------------------------------"

if (-not $TargetDir) {
    if ($env:AXIOM_OCR_MODELS_DIR) {
        $TargetDir = $env:AXIOM_OCR_MODELS_DIR
    } elseif ($env:APPDATA) {
        $TargetDir = Join-Path $env:APPDATA "smart-learning\models\ocr"
    } else {
        $TargetDir = Join-Path $HOME ".config\smart-learning\models\ocr"
    }
}

Write-Host "Custom override models directory: $TargetDir"

# Check Python package availability and built-in bundled ONNX models
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
$hasPackageBundled = $false
if ($pythonCmd) {
    $pkgCheck = & python -c "import importlib.util, pathlib
spec = importlib.util.find_spec('rapidocr')
if spec:
    mdir = pathlib.Path(spec.origin).parent / 'models'
    files = sorted(f.name for f in mdir.glob('*.onnx')) if mdir.exists() else []
    print('rapidocr|' + ','.join(files))
elif importlib.util.find_spec('rapidocr_onnxruntime'):
    print('rapidocr_onnxruntime|')
else:
    print('missing|')" 2>$null
    $parts = ($pkgCheck -split '\|', 2)
    if ($parts[0] -eq "rapidocr") {
        Write-Host "Python RapidOCR package: installed (rapidocr)" -ForegroundColor Green
        if ($parts.Length -gt 1 -and $parts[1]) {
            Write-Host "Package-bundled offline ONNX models: $($parts[1])" -ForegroundColor Green
            $hasPackageBundled = $true
        }
    } elseif ($parts[0] -eq "rapidocr_onnxruntime") {
        Write-Host "Python RapidOCR package: installed (legacy rapidocr_onnxruntime)" -ForegroundColor Yellow
    } else {
        Write-Host "WARN: RapidOCR Python package is not installed yet." -ForegroundColor Yellow
        Write-Host "Install dependencies with: pip install -r requirements.txt"
    }
} else {
    Write-Host "WARN: python was not found in PATH." -ForegroundColor Yellow
}

if ($hasPackageBundled -and -not $Download) {
    Write-Host "OK: RapidOCR already ships offline ONNX models inside the Python package. No download needed." -ForegroundColor Green
    Write-Host "Pass -Download only if you want an extra standalone English mobile bundle (~14 MB) in $TargetDir."
    exit 0
}

$files = @(
    @{
        Name = "ch_PP-OCRv4_det_infer.onnx"
        Url  = "https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv4/ch_PP-OCRv4_det_infer.onnx"
        Desc = "Text detection model (language-agnostic, ~4.5 MB)"
    },
    @{
        Name = "ch_ppocr_mobile_v2.0_cls_infer.onnx"
        Url  = "https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv1/ch_ppocr_mobile_v2.0_cls_infer.onnx"
        Desc = "Angle classifier model (~0.6 MB)"
    },
    @{
        Name = "en_PP-OCRv3_rec_infer.onnx"
        Url  = "https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv3/en_PP-OCRv3_rec_infer.onnx"
        Desc = "English text recognition model (~8.6 MB)"
    },
    @{
        Name = "en_dict.txt"
        Url  = "https://raw.githubusercontent.com/PaddlePaddle/PaddleOCR/main/ppocr/utils/en_dict.txt"
        Desc = "English character dictionary"
    }
)

if (-not (Test-Path $TargetDir)) {
    if ($Download) {
        New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
    }
}

$missing = @()
foreach ($item in $files) {
    $dest = Join-Path $TargetDir $item.Name
    if ((Test-Path $dest) -and ((Get-Item $dest).Length -gt 0)) {
        $sizeKb = [math]::Round((Get-Item $dest).Length / 1KB, 1)
        Write-Host "OK: $($item.Name) ($sizeKb KB)" -ForegroundColor Green
    } else {
        Write-Host "MISSING: $($item.Name) - $($item.Desc)" -ForegroundColor Yellow
        $missing += $item
    }
}

if ($missing.Count -eq 0) {
    Write-Host "OK: All offline PP-OCRv4 mobile ONNX models are present." -ForegroundColor Green
    exit 0
}

if ($Download) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
    foreach ($item in $missing) {
        $dest = Join-Path $TargetDir $item.Name
        Write-Host "Downloading $($item.Name) ..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $item.Url -OutFile $dest -UseBasicParsing
        if (-not (Test-Path $dest) -or (Get-Item $dest).Length -eq 0) {
            Write-Host "ERROR: Downloaded file is empty: $($item.Name)" -ForegroundColor Red
            exit 1
        }
        $sizeKb = [math]::Round((Get-Item $dest).Length / 1KB, 1)
        Write-Host "Saved $($item.Name) ($sizeKb KB)" -ForegroundColor Green
    }
    Write-Host "OK: Offline OCR models are ready in $TargetDir" -ForegroundColor Green
} else {
    Write-Host "Re-run with -Download to fetch missing offline OCR assets:"
    Write-Host "  powershell -ExecutionPolicy Bypass -File scripts/setup_ocr_models.ps1 -Download"
}
