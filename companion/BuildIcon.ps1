# Rebuild the two Windows assets when the original Emeris artwork changes.
param([string[]]$OutputFile = @("$PSScriptRoot/emeris.ico","$PSScriptRoot/../hub/public/emeris.ico"))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$source = [Drawing.Bitmap]::new((Join-Path $PSScriptRoot '../logo/Emeris.png'))
# Centre on the artwork, retaining the full tips. Feather out the near-black
# background in the gaps as well as outside the rim.
$mark = $source.Clone([Drawing.Rectangle]::new(166,131,922,922),[Drawing.Imaging.PixelFormat]::Format32bppArgb)
$source.Dispose()
for ($y=0;$y -lt $mark.Height;$y++){
    for ($x=0;$x -lt $mark.Width;$x++){
        $p=$mark.GetPixel($x,$y)
        $level=[Math]::Max([int]$p.G,[int]$p.B)
        if ($level -lt 40) {
            $alpha=[Math]::Max(0,($level-23)*15)
            $mark.SetPixel($x,$y,[Drawing.Color]::FromArgb($alpha,$p))
        }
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
    $g.DrawImage($mark,0,0,$size,$size)
    $stream=[IO.MemoryStream]::new()
    $frame.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    $data.Add($stream.ToArray())
    $stream.Dispose();$g.Dispose();$frame.Dispose()
}
$mark.Dispose()
$pack=[IO.MemoryStream]::new()
$writer=[IO.BinaryWriter]::new($pack)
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
    foreach($file in $OutputFile){[IO.File]::WriteAllBytes($file,$pack.ToArray())}
} finally {$writer.Dispose()}
