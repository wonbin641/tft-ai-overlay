param(
  [Parameter(Mandatory = $true)]
  [string]$ImagePath,
  [switch]$HudCropMode
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and
  $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRt {
  param($WinRtTask, $ResultType)
  $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  try {
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
  } catch {
    $inner = $_.Exception
    while ($inner.InnerException) { $inner = $inner.InnerException }
    throw $inner.Message
  }
}

[Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
[Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime] | Out-Null

function Invoke-OcrOnBitmap {
  param(
    [System.Drawing.Bitmap]$Bitmap,
    $Engine
  )
  $ms = New-Object System.IO.MemoryStream
  try {
    $Bitmap.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp)
    $ms.Position = 0
    $winRtStream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
    $decoder = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($winRtStream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $softwareBitmap = Await-WinRt ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
      return Await-WinRt ($Engine.RecognizeAsync($softwareBitmap)) ([Windows.Media.Ocr.OcrResult])
    } finally {
      $softwareBitmap.Dispose()
    }
  } finally {
    $ms.Dispose()
  }
}

function Crop-And-Scale {
  param(
    [System.Drawing.Bitmap]$Src,
    [int]$X,
    [int]$Y,
    [int]$W,
    [int]$H,
    [double]$Scale
  )
  $destW = [Math]::Max(32, [int][Math]::Round($W * $Scale))
  $destH = [Math]::Max(24, [int][Math]::Round($H * $Scale))
  $dst = New-Object System.Drawing.Bitmap($destW, $destH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  try {
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $srcRect = New-Object System.Drawing.Rectangle($X, $Y, $W, $H)
    $dstRect = New-Object System.Drawing.Rectangle(0, 0, $destW, $destH)
    $g.DrawImage($Src, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  } finally {
    $g.Dispose()
  }
  return $dst
}

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ko'))
if ($null -eq $engine) {
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
}
if ($null -eq $engine) {
  throw 'Windows OCR 엔진을 초기화할 수 없습니다.'
}

$resolvedPath = (Resolve-Path -LiteralPath $ImagePath).Path
$srcBitmap = [System.Drawing.Bitmap]::FromFile($resolvedPath)
try {
  $width = [double]$srcBitmap.Width
  $height = [double]$srcBitmap.Height
  $lines = @()
  $fullTextParts = @()
  $effectiveMode = 'full_frame'

  # 16:9 / 와이드 게임 화면에서 핵심 7대 TFT HUD 영역만 고속 크롭+적응형 확대 OCR
  if ($HudCropMode -and $width -ge 960 -and $height -ge 540) {
    # QHD(2560x1440) / 4K 이상 고해상도는 이미 선명하므로 불필요한 과확대를 줄여 고속 유지
    $hiDpi = ($width -ge 2400)
    $rois = @(
      @{ name = 'topBar';       x = 0.20; y = 0.00; w = 0.60; h = 0.14; scale = $(if ($hiDpi) { 1.0 } else { 1.4 }) },
      @{ name = 'leftTraits';   x = 0.00; y = 0.10; w = 0.24; h = 0.68; scale = $(if ($hiDpi) { 1.0 } else { 1.35 }) },
      @{ name = 'bottomLeft';   x = 0.00; y = 0.72; w = 0.20; h = 0.28; scale = $(if ($hiDpi) { 1.0 } else { 1.4 }) },
      @{ name = 'bottomGold';   x = 0.36; y = 0.74; w = 0.28; h = 0.16; scale = $(if ($hiDpi) { 1.25 } else { 1.75 }) },
      @{ name = 'bottomShop';   x = 0.19; y = 0.82; w = 0.67; h = 0.18; scale = $(if ($hiDpi) { 1.0 } else { 1.45 }) },
      @{ name = 'centerModal';  x = 0.14; y = 0.14; w = 0.72; h = 0.64; scale = 1.0 },
      @{ name = 'rightPlayers'; x = 0.80; y = 0.10; w = 0.20; h = 0.78; scale = $(if ($hiDpi) { 1.0 } else { 1.3 }) }
    )

    foreach ($roi in $rois) {
      $rx = [Math]::Max(0, [int][Math]::Floor($roi.x * $width))
      $ry = [Math]::Max(0, [int][Math]::Floor($roi.y * $height))
      $rw = [Math]::Min([int]$width - $rx, [int][Math]::Ceiling($roi.w * $width))
      $rh = [Math]::Min([int]$height - $ry, [int][Math]::Ceiling($roi.h * $height))
      if ($rw -lt 24 -or $rh -lt 16) { continue }

      $cropBmp = Crop-And-Scale -Src $srcBitmap -X $rx -Y $ry -W $rw -H $rh -Scale $roi.scale
      try {
        $ocrRes = Invoke-OcrOnBitmap -Bitmap $cropBmp -Engine $engine
        if ($ocrRes.Text) {
          $fullTextParts += $ocrRes.Text
        }
        foreach ($line in $ocrRes.Lines) {
          if ($line.Words.Count -eq 0) { continue }
          $minX = [double]::MaxValue
          $minY = [double]::MaxValue
          $maxX = 0.0
          $maxY = 0.0
          foreach ($w in $line.Words) {
            $r = $w.BoundingRect
            if ($r.X -lt $minX) { $minX = $r.X }
            if ($r.Y -lt $minY) { $minY = $r.Y }
            if (($r.X + $r.Width) -gt $maxX) { $maxX = $r.X + $r.Width }
            if (($r.Y + $r.Height) -gt $maxY) { $maxY = $r.Y + $r.Height }
          }
          $origMinX = $rx + ($minX / $roi.scale)
          $origMinY = $ry + ($minY / $roi.scale)
          $origW = ($maxX - $minX) / $roi.scale
          $origH = ($maxY - $minY) / $roi.scale

          $lines += [ordered]@{
            text = $line.Text
            nx = [math]::Round($origMinX / $width, 4)
            ny = [math]::Round($origMinY / $height, 4)
            nw = [math]::Round($origW / $width, 4)
            nh = [math]::Round($origH / $height, 4)
            roi = $roi.name
          }
        }
      } finally {
        $cropBmp.Dispose()
      }
    }

    if ($lines.Count -ge 2) {
      $effectiveMode = 'hud_roi'
    } else {
      $lines = @()
      $fullTextParts = @()
    }
  }

  # 전체 화면 OCR (기본 모드 또는 HUD ROI 결과가 2줄 미만일 때 안전 폴백)
  if ($effectiveMode -eq 'full_frame') {
    $ocrResult = Invoke-OcrOnBitmap -Bitmap $srcBitmap -Engine $engine
    if ($ocrResult.Text) {
      $fullTextParts += $ocrResult.Text
    }
    foreach ($line in $ocrResult.Lines) {
      if ($line.Words.Count -eq 0) { continue }
      $minX = [double]::MaxValue
      $minY = [double]::MaxValue
      $maxX = 0.0
      $maxY = 0.0
      foreach ($w in $line.Words) {
        $r = $w.BoundingRect
        if ($r.X -lt $minX) { $minX = $r.X }
        if ($r.Y -lt $minY) { $minY = $r.Y }
        if (($r.X + $r.Width) -gt $maxX) { $maxX = $r.X + $r.Width }
        if (($r.Y + $r.Height) -gt $maxY) { $maxY = $r.Y + $r.Height }
      }
      $lines += [ordered]@{
        text = $line.Text
        nx = [math]::Round($minX / $width, 4)
        ny = [math]::Round($minY / $height, 4)
        nw = [math]::Round(($maxX - $minX) / $width, 4)
        nh = [math]::Round(($maxY - $minY) / $height, 4)
        roi = 'full'
      }
    }
  }

  $payload = [ordered]@{
    width = [int]$width
    height = [int]$height
    language = $engine.RecognizerLanguage.LanguageTag
    ocrMode = $effectiveMode
    fullText = ($fullTextParts -join "`n")
    lines = $lines
  }

  $payload | ConvertTo-Json -Depth 5 -Compress
} finally {
  $srcBitmap.Dispose()
}
