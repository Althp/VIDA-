Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$wwwIcons = Join-Path $root 'www\icons'
$assets = Join-Path $root 'assets'
New-Item -ItemType Directory -Force -Path $wwwIcons | Out-Null
New-Item -ItemType Directory -Force -Path $assets | Out-Null

function Get-Color([string]$hex) {
  return [System.Drawing.ColorTranslator]::FromHtml($hex)
}

function New-GradientBrush([System.Drawing.Rectangle]$rect) {
  $c1 = Get-Color '#6366f1'
  $c2 = Get-Color '#8b5cf6'
  return [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, $c1, $c2, [single]45)
}

function Save-Icon([int]$Size, [bool]$Maskable, [string]$Path) {
  $bmp = [System.Drawing.Bitmap]::new($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
  $rect = [System.Drawing.Rectangle]::new(0, 0, $Size, $Size)
  $brush = New-GradientBrush $rect
  $g.FillRectangle($brush, $rect)
  $brush.Dispose()

  $soft = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(36, 255, 255, 255))
  $g.FillEllipse($soft, [int]($Size * 0.62), [int](-$Size * 0.20), [int]($Size * 0.66), [int]($Size * 0.66))
  $g.FillEllipse($soft, [int](-$Size * 0.22), [int]($Size * 0.70), [int]($Size * 0.56), [int]($Size * 0.56))
  $soft.Dispose()

  $fontSize = [single]($Size * $(if ($Maskable) { 0.32 } else { 0.40 }))
  $font = [System.Drawing.Font]::new('Segoe UI', $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = [System.Drawing.StringFormat]::new()
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
  $g.DrawString('V+', $font, $white, [System.Drawing.RectangleF]::new(0, 0, $Size, $Size), $sf)
  $g.Dispose()
  $font.Dispose()
  $white.Dispose()
  $sf.Dispose()
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

function Save-Splash([string]$Path, [string]$BgHex) {
  $Size = 2732
  $bmp = [System.Drawing.Bitmap]::new($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
  $g.Clear((Get-Color $BgHex))

  $iconSize = 560
  $x = [int](($Size - $iconSize) / 2)
  $y = [int](($Size - $iconSize) / 2)
  $rect = [System.Drawing.Rectangle]::new($x, $y, $iconSize, $iconSize)
  $brush = New-GradientBrush $rect
  $r = [int]($iconSize * 0.22)
  $gp = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $gp.AddArc($x, $y, $r * 2, $r * 2, 180, 90)
  $gp.AddArc($x + $iconSize - $r * 2, $y, $r * 2, $r * 2, 270, 90)
  $gp.AddArc($x + $iconSize - $r * 2, $y + $iconSize - $r * 2, $r * 2, $r * 2, 0, 90)
  $gp.AddArc($x, $y + $iconSize - $r * 2, $r * 2, $r * 2, 90, 90)
  $gp.CloseFigure()
  $g.FillPath($brush, $gp)
  $brush.Dispose()
  $gp.Dispose()

  $fontSize = [single]($iconSize * 0.40)
  $font = [System.Drawing.Font]::new('Segoe UI', $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = [System.Drawing.StringFormat]::new()
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
  $g.DrawString('V+', $font, $white, [System.Drawing.RectangleF]::new($x, $y, $iconSize, $iconSize), $sf)
  $g.Dispose()
  $font.Dispose()
  $white.Dispose()
  $sf.Dispose()
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

Save-Icon 180 $false (Join-Path $wwwIcons 'apple-touch-icon.png')
Save-Icon 192 $false (Join-Path $wwwIcons 'icon-192.png')
Save-Icon 512 $false (Join-Path $wwwIcons 'icon-512.png')
Save-Icon 512 $true  (Join-Path $wwwIcons 'icon-maskable-512.png')
Save-Icon 1024 $false (Join-Path $assets 'icon-only.png')
Save-Icon 1024 $true  (Join-Path $assets 'icon-foreground.png')
Save-Icon 1024 $false (Join-Path $assets 'icon-background.png')
Save-Splash (Join-Path $assets 'splash.png') '#f5f5f7'
Save-Splash (Join-Path $assets 'splash-dark.png') '#000000'

Write-Output 'Assets gerados com sucesso.'
