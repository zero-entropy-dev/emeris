# Compile the existing Emeris mark into a multi-resolution monochrome Windows icon.
param([string]$OutputFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$icon = [Drawing.Icon]::new((Join-Path $PSScriptRoot 'emeris.ico'),256,256)
$bitmap = $icon.ToBitmap()
$mark = [Drawing.Bitmap]::new($bitmap.Width,$bitmap.Height)
for ($y=0;$y -lt $bitmap.Height;$y++){
    for ($x=0;$x -lt $bitmap.Width;$x++){
        $p=$bitmap.GetPixel($x,$y)
        $strength=[Math]::Max([int]$p.G,[int]$p.B)
        $alpha=[Math]::Min(255,[Math]::Max(0,[int](($strength-28)*3.8)))
        $mark.SetPixel($x,$y,[Drawing.Color]::FromArgb($alpha,255,255,255))
    }
}
$sizes=16,20,24,32,40,48,64,96,128,256
$data=[Collections.Generic.List[byte[]]]::new()
foreach ($size in $sizes) {
    $frame=[Drawing.Bitmap]::new($size,$size)
    $g=[Drawing.Graphics]::FromImage($frame)
    $g.InterpolationMode='HighQualityBicubic'
    $g.PixelOffsetMode='HighQuality'
    $g.SmoothingMode='AntiAlias'
    # A dark disc keeps the white strokes legible against a light title bar.
    $g.FillEllipse([Drawing.Brushes]::Black,0,0,$size,$size)
    $g.DrawImage($mark,0,0,$size,$size)
    $stream=[IO.MemoryStream]::new()
    $frame.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    $data.Add($stream.ToArray())
    $stream.Dispose();$g.Dispose();$frame.Dispose()
}
$mark.Dispose();$bitmap.Dispose();$icon.Dispose()
$writer=[IO.BinaryWriter]::new([IO.File]::Create($OutputFile))
try {
    $writer.Write([uint16]0);$writer.Write([uint16]1);$writer.Write([uint16]$sizes.Count)
    $offset=6+16*$sizes.Count
    for ($i=0;$i -lt $sizes.Count;$i++){
        $side=[byte]($sizes[$i]%256)
        $writer.Write($side);$writer.Write($side);$writer.Write([uint16]0)
        $writer.Write([uint16]1);$writer.Write([uint16]32)
        $writer.Write([int]$data[$i].Length);$writer.Write([int]$offset)
        $offset+=$data[$i].Length
    }
    foreach($bytes in $data){$writer.Write([byte[]]$bytes)}
} finally {$writer.Dispose()}
