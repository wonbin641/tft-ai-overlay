param(
  [Parameter(Mandatory = $true)]
  [string]$ImagePath
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing

$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and
  $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($AsyncOp, [Type]$ResultType) {
  $task = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($AsyncOp))
  $task.Wait()
  return $task.Result
}

function Invoke-OcrFile($Engine, [string]$Path) {
  $file = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
  $stream = Await-WinRT ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  try {
    $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
      return Await-WinRT ($Engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    } finally {
      $bitmap.Dispose()
    }
  } finally {
    $stream.Dispose()
  }
}

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$koLang = [Windows.Globalization.Language]::new('ko')
$engine = if ([Windows.Media.Ocr.OcrEngine]::IsLanguageSupported($koLang)) {
  [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($koLang)
} else {
  [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
}

if ($null -eq $engine) {
  [ordered]@{ ok = $false; error = 'Windows OCR 엔진 초기화 실패'; lines = @(); elapsedMs = 0 } | ConvertTo-Json -Compress
  exit 0
}

$srcBmp = [System.Drawing.Bitmap]::FromFile($ImagePath)
$w = $srcBmp.Width
$h = $srcBmp.Height
$tempFiles = New-Object System.Collections.Generic.List[string]
$outLines = New-Object System.Collections.Generic.List[object]

try {
  $rois = @(
    @{ name = 'topBar';      x = 0.28; y = 0.00; rw = 0.44; rh = 0.085; scale = 1.6 },
    @{ name = 'bottomLeft';  x = 0.00; y = 0.78; rw = 0.22; rh = 0.22;  scale = 1.6 },
    @{ name = 'bottomGold';  x = 0.42; y = 0.77; rw = 0.16; rh = 0.10;  scale = 2.0 },
    @{ name = 'bottomShop';  x = 0.20; y = 0.84; rw = 0.62; rh = 0.16;  scale = 1.4 },
    @{ name = 'rightHp';     x = 0.84; y = 0.14; rw = 0.16; rh = 0.56;  scale = 1.5 },
    @{ name = 'centerModal'; x = 0.18; y = 0.18; rw = 0.64; rh = 0.52;  scale = 1.2 }
  )

  $hiDpi = ($w -ge 2400)
  foreach ($r in $rois) {
    $rx = [Math]::Max(0, [int]([Math]::Floor($w * $r.x)))
    $ry = [Math]::Max(0, [int]([Math]::Floor($h * $r.y)))
    $rw = [Math]::Min($w - $rx, [int]([Math]::Ceiling($w * $r.rw)))
    $rh = [Math]::Min($h - $ry, [int]([Math]::Ceiling($h * $r.rh)))
    if ($rw -lt 24 -or $rh -lt 16) { continue }

    $sc = if ($hiDpi) { [Math]::Min(1.25, $r.scale) } else { $r.scale }
    $dw = [int]([Math]::Round($rw * $sc))
    $dh = [int]([Math]::Round($rh * $sc))

    $crop = New-Object System.Drawing.Bitmap($dw, $dh)
    $g = [System.Drawing.Graphics]::FromImage($crop)
    try {
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.DrawImage($srcBmp, (New-Object System.Drawing.Rectangle(0, 0, $dw, $dh)), (New-Object System.Drawing.Rectangle($rx, $ry, $rw, $rh)), [System.Drawing.GraphicsUnit]::Pixel)
    } finally {
      $g.Dispose()
    }

    $tmpPath = Join-Path ([System.IO.Path]::GetTempPath()) ("tft-trash-ocr-" + [guid]::NewGuid().ToString('N') + ".png")
    $crop.Save($tmpPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $crop.Dispose()
    $tempFiles.Add($tmpPath)

    try {
      $res = Invoke-OcrFile -Engine $engine -Path $tmpPath
      foreach ($line in $res.Lines) {
        $txt = ($line.Text -replace '\s+', ' ').Trim()
        if ($txt.Length -gt 0) {
          $outLines.Add([ordered]@{ roi = $r.name; text = $txt })
        }
      }
    } catch {
      # 개별 ROI 실패 무시
    }
  }
} finally {
  $srcBmp.Dispose()
  foreach ($tf in $tempFiles) {
    Remove-Item $tf -Force -ErrorAction SilentlyContinue
  }
}

$sw.Stop()
[ordered]@{
  ok = $true
  width = $w
  height = $h
  elapsedMs = $sw.ElapsedMilliseconds
  lines = $outLines
} | ConvertTo-Json -Depth 4 -Compress
