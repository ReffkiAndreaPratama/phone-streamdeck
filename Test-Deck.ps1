# Tes mandiri Phone Stream Deck
# Menjalankan server sementara di port terpisah lalu memeriksa semua endpoint.
# Pakai: powershell -ExecutionPolicy Bypass -File .\Test-Deck.ps1

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Port = 18735
$Base = "http://localhost:$Port"
$script:Pass = 0
$script:Fail = 0

function Test-Item {
    param([string]$Name, [scriptblock]$Body)
    try {
        & $Body
        Write-Host "  PASS  $Name" -ForegroundColor Green
        $script:Pass++
    } catch {
        Write-Host "  FAIL  $Name" -ForegroundColor Red
        Write-Host "        $($_.Exception.Message)" -ForegroundColor DarkRed
        $script:Fail++
    }
}

Write-Host ''
Write-Host '  Phone Stream Deck - Tes Mandiri' -ForegroundColor Cyan
Write-Host '  -------------------------------' -ForegroundColor Cyan
Write-Host ''

$launcher = Join-Path $Root 'Start-StreamDeck.ps1'
# Path bisa mengandung spasi -> harus dikutip eksplisit.
# Output di-redirect ke file: proses tersembunyi tanpa redirect bisa "macet" menunggu output.
$argLine = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -Port {1} -NoBrowser' -f $launcher, $Port
$outFile = Join-Path $env:TEMP ('deck_selftest_server_' + [guid]::NewGuid().ToString('N') + '.out')
$errFile = $outFile -replace '\.out$', '.err'
$proc = Start-Process powershell -ArgumentList $argLine -PassThru -WindowStyle Hidden -RedirectStandardOutput $outFile -RedirectStandardError $errFile

try {
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        if ($proc.HasExited) {
            throw "Server tes berhenti terlalu cepat (exit code $($proc.ExitCode)). Cek pesan error di atas."
        }
        $client = [System.Net.Sockets.TcpClient]::new()
        try {
            $async = $client.ConnectAsync('127.0.0.1', $Port)
            if ($async.Wait(1000) -and $client.Connected) { $ready = $true; break }
        } catch { } finally {
            $client.Dispose()
        }
    }
    if (-not $ready) {
        $diag = ''
        if (Test-Path $outFile) { $diag += "`n--- output server ---`n" + (Get-Content $outFile -Raw -ErrorAction SilentlyContinue) }
        if (Test-Path $errFile) { $diag += "`n--- error server ---`n" + (Get-Content $errFile -Raw -ErrorAction SilentlyContinue) }
        throw "Server tidak siap di port $Port setelah 20 detik$diag"
    }

    Test-Item 'API info merespons' {
        $info = (Invoke-WebRequest "$Base/api/info" -UseBasicParsing).Content | ConvertFrom-Json
        if (-not $info.port) { throw 'field port tidak ada' }
        if (-not $info.ip) { throw 'field ip tidak ada' }
    }

    Test-Item 'Halaman deck & editor tersedia' {
        $deck = (Invoke-WebRequest "$Base/" -UseBasicParsing).Content
        if ($deck -notmatch 'deck-body') { throw 'index.html tidak valid' }
        $editor = (Invoke-WebRequest "$Base/editor" -UseBasicParsing).Content
        if ($editor -notmatch 'editor-body') { throw 'editor.html tidak valid' }
        $css = (Invoke-WebRequest "$Base/css/style.css" -UseBasicParsing).Content
        if ($css -notmatch '--lime') { throw 'style.css tidak valid' }
        $js = (Invoke-WebRequest "$Base/js/deck.js" -UseBasicParsing).Content
        if ($js -notmatch 'press') { throw 'deck.js tidak valid' }
    }

    Test-Item 'Config bisa dibaca' {
        $cfg = (Invoke-WebRequest "$Base/api/config" -UseBasicParsing).Content | ConvertFrom-Json
        if (-not $cfg.pages) { throw 'config tidak punya pages' }
    }

    Test-Item 'States toggle tersedia' {
        $states = (Invoke-WebRequest "$Base/api/states" -UseBasicParsing).Content | ConvertFrom-Json
        if (-not ($states.PSObject.Properties.Name -contains 'toggles')) { throw 'field toggles tidak ada' }
    }

    Test-Item 'Aksi command dieksekusi (via /api/test)' {
        $out = Join-Path $env:TEMP ('deck_selftest_' + [guid]::NewGuid().ToString('N') + '.txt')
        $action = @{ type = 'command'; command = "'ok-deck' | Set-Content -Path '$out'" } | ConvertTo-Json
        $r = (Invoke-WebRequest "$Base/api/test" -Method POST -Body $action -UseBasicParsing).Content | ConvertFrom-Json
        if (-not $r.ok) { throw "test gagal: $($r.message)" }
        $found = $false
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 300
            if (Test-Path $out) { $found = $true; break }
        }
        if ($found) { Remove-Item $out -Force -ErrorAction SilentlyContinue }
        if (-not $found) { throw 'file hasil command tidak dibuat' }
    }

    Test-Item 'Tombol tidak dikenal ditolak (404)' {
        try {
            Invoke-WebRequest "$Base/api/press" -Method POST -Body '{"pageId":"tidak-ada","buttonId":"x"}' -UseBasicParsing | Out-Null
            throw 'seharusnya 404'
        } catch {
            $resp = $_.Exception.Response
            if ($resp -and [int]$resp.StatusCode -eq 404) { return }
            throw
        }
    }

    Test-Item 'Config round-trip (simpan kembali tanpa perubahan)' {
        $raw = (Invoke-WebRequest "$Base/api/config" -UseBasicParsing).Content
        $r = (Invoke-WebRequest "$Base/api/config" -Method POST -Body $raw -ContentType 'application/json' -UseBasicParsing).Content | ConvertFrom-Json
        if (-not $r.ok) { throw "simpan gagal: $($r.message)" }
        $cfg2 = (Invoke-WebRequest "$Base/api/config" -UseBasicParsing).Content | ConvertFrom-Json
        if ($cfg2.pages.Count -ne ($raw | ConvertFrom-Json).pages.Count) { throw 'jumlah halaman berubah' }
    }

    Test-Item 'JSON rusak ditolak (400)' {
        try {
            Invoke-WebRequest "$Base/api/config" -Method POST -Body '{bukan json' -UseBasicParsing | Out-Null
            throw 'seharusnya ditolak'
        } catch {
            $resp = $_.Exception.Response
            if ($resp -and [int]$resp.StatusCode -eq 400) { return }
            throw
        }
    }
} finally {
    if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item $outFile, $errFile -Force -ErrorAction SilentlyContinue
    Write-Host ''
    Write-Host "  Hasil: $script:Pass lulus, $script:Fail gagal" -ForegroundColor $(if ($script:Fail -eq 0) { 'Green' } else { 'Red' })
    Write-Host ''
}
