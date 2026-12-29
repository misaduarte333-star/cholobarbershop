param(
    [string]$Url = "http://localhost:3000/tablet",
    [int]$LocalPort = 3000,
    [switch]$SkipReverse
)

$adb = "$env:LOCALAPPDATA\Android\platform-tools\adb.exe"
if (-not (Test-Path $adb)) {
    Write-Error "No se encontro adb.exe en $adb"
    exit 1
}

Write-Host "Verificando tablet conectada..." -ForegroundColor Cyan
& $adb devices -l

if (-not $SkipReverse -and $Url -like "http://localhost:*") {
    Write-Host "Configurando tunel adb reverse tcp:$LocalPort -> tcp:$LocalPort..." -ForegroundColor Cyan
    & $adb reverse "tcp:$LocalPort" "tcp:$LocalPort"
}

Write-Host "Activando pantalla siempre encendida por USB..." -ForegroundColor Cyan
& $adb shell "svc power stayon usb; input keyevent KEYCODE_WAKEUP"

Write-Host "Abriendo tablero en la tablet: $Url" -ForegroundColor Green
& $adb shell "am start -a android.intent.action.VIEW -d '$Url' com.android.chrome"
