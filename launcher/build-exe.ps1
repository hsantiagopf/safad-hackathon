# Genera un .exe autónomo (servidor + app incrustada) a partir de una carpeta con proyecto Vite.
#
# Uso (desde la raíz del proyecto):
#   powershell -ExecutionPolicy Bypass -File launcher\build-exe.ps1 `
#       -Port 3001 -Id v3 -Label "v3" -OutFile "C:\ruta\Cuenta Atras Parciales v3.exe"
#
# -SourceRoot  Proyecto a compilar con `npm run build` (por defecto, este).
#              Si el proyecto ya trae dist/ y no tiene package.json, se usa tal cual.
# -Port        Puerto local. Cada versión necesita uno distinto para abrirse a la vez.
#              El almacenamiento del navegador es por puerto: cada versión guarda sus propios datos.
# -Id          Identificador del candado de instancia única (distinto por versión).
param(
    [string]$SourceRoot = (Split-Path -Parent $PSScriptRoot),
    [int]$Port = 3040,
    [string]$Id = 'safad',
    [string]$Label = '',
    [string]$OutFile = (Join-Path (Split-Path -Parent $PSScriptRoot) 'Safad.exe'),
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$launcherDir = $PSScriptRoot

if (-not $SkipBuild) {
    Push-Location $SourceRoot
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "Falló npm run build en $SourceRoot" }
    } finally { Pop-Location }
}

$dist = Join-Path $SourceRoot 'dist'
if (-not (Test-Path (Join-Path $dist 'index.html'))) { throw "No existe $dist\index.html" }

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "No se encontró csc.exe en $csc" }

# Copia temporal de Program.cs con puerto, candado y rótulos de esta versión
$work = Join-Path $env:TEMP ('exe_build_' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work | Out-Null
try {
    $suffix = if ($Label) { " ($Label)" } else { '' }
    $src = Get-Content (Join-Path $launcherDir 'Program.cs') -Raw -Encoding UTF8
    $src = $src.Replace('public const int Port = 3040;', "public const int Port = $Port;")
    $src = $src.Replace('"http://localhost:3040/"', "`"http://localhost:$Port/`"")
    $src = $src.Replace('SafadTrayMutex_safad', "SafadTrayMutex_$Id")
    $src = $src.Replace('(Activo - Puerto 3040)', "(Activo - Puerto $Port)")
    $src = $src.Replace('"Safad está activo"', "`"Safad$suffix está activo`"")
    $src = $src.Replace('[assembly: AssemblyTitle("Safad")]', "[assembly: AssemblyTitle(`"Safad$suffix`")]")
    $srcFile = Join-Path $work 'Program.cs'
    [IO.File]::WriteAllText($srcFile, $src, (New-Object Text.UTF8Encoding($true)))

    $distFull = (Resolve-Path $dist).Path
    $resources = Get-ChildItem -Path $dist -Recurse -File | ForEach-Object {
        $rel = $_.FullName.Substring($distFull.Length + 1)
        "/resource:$($_.FullName),app/$($rel.Replace('\', '/'))"
    }

    $outDir = Split-Path -Parent $OutFile
    if ($outDir) { New-Item -ItemType Directory -Force $outDir | Out-Null }

    $ico = Join-Path $launcherDir 'app.ico'
    & $csc /nologo /target:winexe /optimize+ "/win32icon:$ico" "/out:$OutFile" `
        /reference:System.Windows.Forms.dll /reference:System.Drawing.dll `
        "/resource:$ico,app.ico" @resources $srcFile
    if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación con csc.exe' }
    Write-Host "Generado: $OutFile  (puerto $Port)"
}
finally {
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
