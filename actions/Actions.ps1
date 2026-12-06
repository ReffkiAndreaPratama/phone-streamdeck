# Action dispatcher

function Focus-Window {
    param([string]$Title)
    try {
        Add-Type -AssemblyName Microsoft.VisualBasic
        [Microsoft.VisualBasic.Interaction]::AppActivate($Title) | Out-Null
        Start-Sleep -Milliseconds 200
    } catch { }
}

function ConvertTo-HashtableProp {
    param($Value)
    if (-not $Value) { return @{} }
    if ($Value -is [string]) {
        $t = $Value.Trim()
        if (-not $t) { return @{} }
        $Value = $t | ConvertFrom-Json
    }
    $h = @{}
    if ($Value -is [System.Collections.IDictionary]) {
        foreach ($k in $Value.Keys) { $h[[string]$k] = [string]$Value[$k] }
    } else {
        foreach ($p in $Value.PSObject.Properties) { $h[$p.Name] = [string]$p.Value }
    }
    return $h
}

function Invoke-AppAction {
    param([string]$Target, [string]$Arguments)
    if (-not $Target) { throw 'Target aplikasi kosong' }
    if ($Arguments) { Start-Process -FilePath $Target -ArgumentList $Arguments }
    else { Start-Process -FilePath $Target }
}

function Invoke-CommandAction {
    param([string]$Command)
    if (-not $Command.Trim()) { throw 'Perintah kosong' }
    $tmp = Join-Path $env:TEMP ('deck_cmd_' + [guid]::NewGuid().ToString('N') + '.ps1')
    $content = $Command + "`r`nRemove-Item -LiteralPath '$tmp' -Force -ErrorAction SilentlyContinue"
    [System.IO.File]::WriteAllText($tmp, $content, (New-Object System.Text.UTF8Encoding($false)))
    Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $tmp) -WindowStyle Hidden
}

function Invoke-HttpAction {
    param($Action)
    $url = [string]$Action.url
    if (-not $url) { return @{ ok = $false; message = 'URL kosong' } }

    $method = 'GET'
    if ($Action.method) { $method = [string]$Action.method }

    $params = @{ Uri = $url; Method = $method; UseBasicParsing = $true; TimeoutSec = 10 }
    $headers = ConvertTo-HashtableProp -Value $Action.headers
    if ($headers -and $headers.Count -gt 0) { $params.Headers = $headers }
    if ($Action.body) { $params.Body = [string]$Action.body }

    $oldCallback = [System.Net.ServicePointManager]::ServerCertificateValidationCallback
    try {
        if ($Action.ignoreSsl) { [System.Net.ServicePointManager]::ServerCertificateValidationCallback = { $true } }
        $resp = Invoke-WebRequest @params
        return @{ ok = $true; message = "HTTP $([int]$resp.StatusCode)" }
    } finally {
        [System.Net.ServicePointManager]::ServerCertificateValidationCallback = $oldCallback
    }
}

function Invoke-ObsAction {
    param($Action)
    $hostName = '127.0.0.1'
    if ($Action.host) { $hostName = [string]$Action.host }
    $port = 4455
    if ($Action.port) { $port = [int]$Action.port }
    $requestType = [string]$Action.requestType
    if (-not $requestType) { return @{ ok = $false; message = 'Request OBS kosong' } }

    $requestData = $null
    if ($Action.requestData) {
        if ($Action.requestData -is [string]) {
            $t = $Action.requestData.Trim()
            if ($t) { $requestData = $t | ConvertFrom-Json }
        } else {
            $requestData = $Action.requestData
        }
    }

    return Invoke-ObsRequest -HostName $hostName -Port $port -Password ([string]$Action.password) -RequestType $requestType -RequestData $requestData
}

function Invoke-DeckAction {
    param($Action)
    try {
        if ($null -eq $Action -or -not $Action.type) { return @{ ok = $false; message = 'Aksi kosong' } }
        switch ([string]$Action.type) {
            'hotkey' {
                Send-Hotkey -Keys ([string]$Action.keys) -FocusWindow ([string]$Action.focusWindow)
                return @{ ok = $true }
            }
            'text' {
                Send-TextAction -Text ([string]$Action.text) -FocusWindow ([string]$Action.focusWindow)
                return @{ ok = $true }
            }
            'app' {
                Invoke-AppAction -Target ([string]$Action.target) -Arguments ([string]$Action.arguments)
                return @{ ok = $true }
            }
            'command' {
                Invoke-CommandAction -Command ([string]$Action.command)
                return @{ ok = $true }
            }
            'http' { return Invoke-HttpAction -Action $Action }
            'obs' { return Invoke-ObsAction -Action $Action }
            'iot' {
                $hubUrl = [string]$Action.url
                if (-not $hubUrl) { return @{ ok = $false; message = 'URL hub IOT kosong' } }
                $hubUrl = $hubUrl.TrimEnd('/')

                if ($Action.deviceId) {
                    $deviceState = 'toggle'
                    if ($Action.state) { $deviceState = [string]$Action.state }
                    $endpoint = "$hubUrl/api/devices/" + [uri]::EscapeDataString([string]$Action.deviceId)
                    $body = (@{ state = $deviceState } | ConvertTo-Json -Compress)
                } elseif ($Action.sensorId) {
                    $endpoint = "$hubUrl/api/sensors/" + [uri]::EscapeDataString([string]$Action.sensorId)
                    $body = '{}'
                    if ($Action.data) { $body = [string]$Action.data }
                } else {
                    return @{ ok = $false; message = 'Isi deviceId atau sensorId untuk aksi IOT' }
                }

                try {
                    # timeout lebih panjang dari hub (hub bisa menunggu URL perangkat ~8 dtk)
                    $resp = Invoke-WebRequest -Uri $endpoint -Method Post -Body $body -ContentType 'application/json' -UseBasicParsing -TimeoutSec 20
                    $data = $resp.Content | ConvertFrom-Json
                    $msg = 'IOT ok'
                    if ($data.state) { $msg = "IOT: $($data.deviceId) $($data.state)" }
                    if ($data.device -and -not $data.device.ok) { $msg = "IOT: state $($data.state), perangkat gagal: $($data.device.message)" }
                    return @{ ok = $true; message = $msg }
                } catch {
                    return @{ ok = $false; message = ("Hub IOT gagal: " + $_.Exception.Message) }
                }
            }
            'delay' {
                $ms = 400
                if ($Action.ms) { $ms = [int]$Action.ms }
                if ($ms -gt 0) { Start-Sleep -Milliseconds $ms }
                return @{ ok = $true }
            }
            'sequence' {
                if (-not $Action.steps -or @($Action.steps).Count -eq 0) { return @{ ok = $false; message = 'Sequence kosong' } }
                $messages = [System.Collections.Generic.List[string]]::new()
                foreach ($step in $Action.steps) {
                    $result = Invoke-DeckAction -Action $step
                    if (-not $result.ok) { return $result }
                    if ($result.message) { $messages.Add([string]$result.message) }
                }
                return @{ ok = $true; message = ($messages -join '; ') }
            }
            default { return @{ ok = $false; message = "Tipe aksi tidak dikenal: $($Action.type)" } }
        }
    } catch {
        return @{ ok = $false; message = $_.Exception.Message }
    }
}
