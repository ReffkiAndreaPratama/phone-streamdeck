# Minimal OBS WebSocket v5 client (one request per connection)

function Receive-WsMessage {
    param($Ws)
    $buffer = New-Object byte[] 65536
    $segment = [System.ArraySegment[byte]]::new($buffer)
    $sb = [System.Text.StringBuilder]::new()
    do {
        $result = $Ws.ReceiveAsync($segment, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult()
        if ($result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { return $null }
        [void]$sb.Append([System.Text.Encoding]::UTF8.GetString($buffer, 0, $result.Count))
    } while (-not $result.EndOfMessage)
    return $sb.ToString()
}

function Send-WsMessage {
    param($Ws, [string]$Text)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    $segment = [System.ArraySegment[byte]]::new($bytes)
    $Ws.SendAsync($segment, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult()
}

function Invoke-ObsRequest {
    param(
        [string]$HostName = '127.0.0.1',
        [int]$Port = 4455,
        [string]$Password = '',
        [string]$RequestType,
        $RequestData
    )

    $ws = [System.Net.WebSockets.ClientWebSocket]::new()
    $ct = [System.Threading.CancellationToken]::None
    try {
        $cts = [System.Threading.CancellationTokenSource]::new()
        $cts.CancelAfter(5000)
        try {
            $ws.ConnectAsync([Uri]"ws://${HostName}:$Port", $cts.Token).GetAwaiter().GetResult()
        } catch {
            return @{ ok = $false; message = "Tidak bisa terhubung ke OBS di ${HostName}:$Port (aktif?)" }
        } finally {
            $cts.Dispose()
        }

        $helloText = Receive-WsMessage -Ws $ws
        if (-not $helloText) { return @{ ok = $false; message = 'OBS menutup koneksi' } }
        $hello = $helloText | ConvertFrom-Json

        $identify = @{ op = 1; d = @{ rpcVersion = 1 } }
        if ($hello.d.authentication) {
            $salt = [string]$hello.d.authentication.salt
            $challenge = [string]$hello.d.authentication.challenge
            $sha = [System.Security.Cryptography.SHA256]::Create()
            $secret = [Convert]::ToBase64String($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($Password + $salt)))
            $auth = [Convert]::ToBase64String($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($secret + $challenge)))
            $identify.d.authentication = $auth
        }
        Send-WsMessage -Ws $ws -Text ($identify | ConvertTo-Json -Depth 5 -Compress)

        $identified = Receive-WsMessage -Ws $ws
        if (-not $identified) { return @{ ok = $false; message = 'OBS menolak koneksi (password salah?)' } }
        $identifiedObj = $identified | ConvertFrom-Json
        if ($identifiedObj.op -ne 2) {
            $msg = 'OBS menolak koneksi'
            if ($identifiedObj.d.authentication) { $msg = 'Password OBS salah' }
            return @{ ok = $false; message = $msg }
        }

        $requestId = [guid]::NewGuid().ToString()
        $request = @{ op = 6; d = @{ requestType = $RequestType; requestId = $requestId } }
        if ($RequestData) { $request.d.requestData = $RequestData }
        Send-WsMessage -Ws $ws -Text ($request | ConvertTo-Json -Depth 10 -Compress)

        for ($i = 0; $i -lt 8; $i++) {
            $raw = Receive-WsMessage -Ws $ws
            if (-not $raw) { break }
            $msg = $raw | ConvertFrom-Json
            if ($msg.op -eq 7 -and $msg.d.requestId -eq $requestId) {
                if ($msg.d.requestStatus.result) { return @{ ok = $true; message = "OBS: $RequestType" } }
                $comment = [string]$msg.d.requestStatus.comment
                if (-not $comment) { $comment = "Kode $($msg.d.requestStatus.code)" }
                return @{ ok = $false; message = "OBS: $comment" }
            }
            if ($msg.op -eq 9) { return @{ ok = $false; message = "OBS: $($msg.d.error)" } }
        }
        return @{ ok = $false; message = 'Tidak ada respons dari OBS' }
    } catch {
        return @{ ok = $false; message = ('OBS: ' + $_.Exception.Message) }
    } finally {
        try { $ws.Dispose() } catch { }
    }
}
