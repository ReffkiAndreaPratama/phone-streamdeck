# HTTP routing: API + static files

if (-not $script:ToggleStates) { $script:ToggleStates = @{} }

function Write-ActionLog {
    param([string]$Root, [string]$PageId, [string]$ButtonId, [string]$Mode, $Result)
    try {
        $logDir = Join-Path $Root 'logs'
        if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
        $status = 'OK'
        if (-not $Result.ok) { $status = 'GAGAL' }
        $msg = ''
        if ($Result.message) { $msg = ' | ' + $Result.message }
        $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + " | $Mode | $PageId/$ButtonId | $status$msg"
        Add-Content -LiteralPath (Join-Path $logDir 'actions.log') -Value $line -Encoding UTF8
    } catch { }
}

function Send-JsonResponse {
    param($Stream, $Data, [int]$StatusCode = 200)
    $json = $Data | ConvertTo-Json -Depth 30 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    Send-HttpResponse -Stream $Stream -StatusCode $StatusCode -ContentType 'application/json; charset=utf-8' -Body $bytes
}

function Invoke-Route {
    param($Request, $Stream, [string]$Root, [string]$ConfigPath, [int]$Port)

    $method = $Request.Method
    $path = $Request.Path

    try {
        if ($path -eq '/api/info') {
            Send-JsonResponse -Stream $Stream -Data @{
                ip       = Get-LanIpAddress
                port     = $Port
                hostname = $env:COMPUTERNAME
                version  = '1.0.0'
            }
            return
        }

        # PIN opsional untuk API yang bisa mengubah/menjalankan sesuatu
        $protectedPaths = @('/api/config', '/api/press', '/api/test', '/api/states')
        if ($protectedPaths -contains $path) {
            $pinCfg = Read-DeckConfig -Path $ConfigPath
            $requiredPin = [string]$pinCfg.pin
            if ($requiredPin) {
                $givenPin = ''
                if ($Request.Headers.ContainsKey('x-deck-pin')) { $givenPin = [string]$Request.Headers['x-deck-pin'] }
                if ($givenPin -ne $requiredPin) {
                    Send-JsonResponse -Stream $Stream -StatusCode 401 -Data @{ ok = $false; auth = $true; message = 'PIN diperlukan atau salah' }
                    return
                }
            }
        }

        if ($path -eq '/api/config') {
            if ($method -eq 'GET') {
                $raw = Get-Content -LiteralPath $ConfigPath -Raw -Encoding UTF8
                $cfg = $raw | ConvertFrom-Json
                Send-JsonResponse -Stream $Stream -Data $cfg
                return
            }
            if ($method -eq 'POST') {
                try {
                    Write-DeckConfig -Path $ConfigPath -Json $Request.Body | Out-Null
                } catch {
                    Send-JsonResponse -Stream $Stream -StatusCode 400 -Data @{ ok = $false; message = ("JSON tidak valid: " + $_.Exception.Message) }
                    return
                }
                Send-JsonResponse -Stream $Stream -Data @{ ok = $true }
                return
            }
            Send-JsonResponse -Stream $Stream -StatusCode 405 -Data @{ ok = $false; message = 'Method tidak didukung' }
            return
        }

        if ($path -eq '/api/test') {
            if ($method -ne 'POST') {
                Send-JsonResponse -Stream $Stream -StatusCode 405 -Data @{ ok = $false; message = 'Gunakan POST' }
                return
            }
            $action = $null
            try { $action = $Request.Body | ConvertFrom-Json } catch {
                Send-JsonResponse -Stream $Stream -StatusCode 400 -Data @{ ok = $false; message = 'Body bukan JSON valid' }
                return
            }
            if (-not $action -or -not $action.type) {
                Send-JsonResponse -Stream $Stream -StatusCode 400 -Data @{ ok = $false; message = 'Aksi kosong' }
                return
            }
            $result = Invoke-DeckAction -Action $action
            Send-JsonResponse -Stream $Stream -Data $result
            return
        }

        if ($path -eq '/api/states') {
            if ($method -ne 'GET') {
                Send-JsonResponse -Stream $Stream -StatusCode 405 -Data @{ ok = $false; message = 'Gunakan GET' }
                return
            }
            Send-JsonResponse -Stream $Stream -Data @{ toggles = $script:ToggleStates }
            return
        }

        if ($path -eq '/api/monitor') {
            if ($method -ne 'GET') {
                Send-JsonResponse -Stream $Stream -StatusCode 405 -Data @{ ok = $false; message = 'Gunakan GET' }
                return
            }
            $result = @{ ok = $true }
            try { $result.cpu = [int](Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -ErrorAction Stop).PercentProcessorTime } catch { $result.cpu = $null }
            try {
                $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
                $totalMb = [math]::Round($os.TotalVisibleMemorySize / 1024)
                $freeMb = [math]::Round($os.FreePhysicalMemory / 1024)
                $percent = 0
                if ($totalMb -gt 0) { $percent = [math]::Round(($totalMb - $freeMb) / $totalMb * 100) }
                $result.ram = @{ usedMb = ($totalMb - $freeMb); totalMb = $totalMb; percent = $percent }
            } catch { $result.ram = $null }
            try {
                $drive = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" -ErrorAction Stop
                $result.disk = @{ percent = [math]::Round(($drive.Size - $drive.FreeSpace) / $drive.Size * 100); freeGb = [math]::Round($drive.FreeSpace / 1GB, 1) }
            } catch { $result.disk = $null }
            Send-JsonResponse -Stream $Stream -Data $result
            return
        }

        if ($path -eq '/api/press') {
            if ($method -ne 'POST') {
                Send-JsonResponse -Stream $Stream -StatusCode 405 -Data @{ ok = $false; message = 'Gunakan POST' }
                return
            }
            $payload = $null
            try { $payload = $Request.Body | ConvertFrom-Json } catch {
                Send-JsonResponse -Stream $Stream -StatusCode 400 -Data @{ ok = $false; message = 'Body bukan JSON valid' }
                return
            }
            $cfg = Read-DeckConfig -Path $ConfigPath
            $page = $cfg.pages | Where-Object { $_.id -eq $payload.pageId } | Select-Object -First 1
            if (-not $page) {
                Send-JsonResponse -Stream $Stream -StatusCode 404 -Data @{ ok = $false; message = 'Halaman tidak ditemukan' }
                return
            }
            $button = $page.buttons | Where-Object { $_.id -eq $payload.buttonId } | Select-Object -First 1
            if (-not $button) {
                Send-JsonResponse -Stream $Stream -StatusCode 404 -Data @{ ok = $false; message = 'Tombol tidak ditemukan' }
                return
            }

            $mode = 'tap'
            if ($payload.mode) { $mode = [string]$payload.mode }

            $action = $button.action
            if ($mode -eq 'hold' -and $button.actionHold -and $button.actionHold.type) {
                $action = $button.actionHold
            }
            if (-not $action -or -not $action.type) {
                Send-JsonResponse -Stream $Stream -StatusCode 400 -Data @{ ok = $false; message = 'Tombol tanpa aksi' }
                return
            }

            if ([string]$action.type -eq 'toggle') {
                $key = "$($page.id)/$($button.id)"
                $on = -not [bool]$script:ToggleStates[$key]
                $script:ToggleStates[$key] = $on
                $sub = $null
                if ($on) { $sub = $action.on } else { $sub = $action.off }
                if ($sub -and $sub.type) { $result = Invoke-DeckAction -Action $sub }
                else { $result = @{ ok = $true } }
                $result.toggled = $on
                Write-ActionLog -Root $Root -PageId $page.id -ButtonId $button.id -Mode "$mode/toggle" -Result $result
                Send-JsonResponse -Stream $Stream -Data $result
                return
            }

            $result = Invoke-DeckAction -Action $action
            Write-ActionLog -Root $Root -PageId $page.id -ButtonId $button.id -Mode $mode -Result $result
            Send-JsonResponse -Stream $Stream -Data $result
            return
        }

        # --- static files ---
        if ($path -eq '/') { $path = '/index.html' }
        elseif ($path -eq '/editor') { $path = '/editor.html' }

        if ($path -match '\.\.') {
            Send-JsonResponse -Stream $Stream -StatusCode 400 -Data @{ ok = $false; message = 'Path tidak valid' }
            return
        }

        $relative = $path.TrimStart('/') -replace '/', [System.IO.Path]::DirectorySeparatorChar
        $full = Join-Path (Join-Path $Root 'public') $relative
        if (Test-Path -LiteralPath $full -PathType Leaf) {
            $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
            $mime = 'application/octet-stream'
            if ($script:MimeTypes.ContainsKey($ext)) { $mime = $script:MimeTypes[$ext] }
            $bytes = [System.IO.File]::ReadAllBytes($full)
            Send-HttpResponse -Stream $Stream -StatusCode 200 -ContentType $mime -Body $bytes
            return
        }

        Send-HttpResponse -Stream $Stream -StatusCode 404 -ContentType 'text/plain; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes('Not found'))
    } catch {
        try {
            Send-JsonResponse -Stream $Stream -StatusCode 500 -Data @{ ok = $false; message = $_.Exception.Message }
        } catch { }
    }
}
