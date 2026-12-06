# Config helpers for Phone Stream Deck

function Read-DeckConfig {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { throw "Config tidak ditemukan: $Path" }
    $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
    try {
        return ($raw | ConvertFrom-Json)
    } catch {
        $bak = "$Path.bak"
        if (Test-Path -LiteralPath $bak) {
            Write-Warning "Config rusak, memakai backup: $bak"
            return ((Get-Content -LiteralPath $bak -Raw -Encoding UTF8) | ConvertFrom-Json)
        }
        throw
    }
}

function Write-DeckConfig {
    param([string]$Path, [string]$Json)
    $obj = $Json | ConvertFrom-Json  # validasi dulu
    if ($null -eq $obj.pages) { throw 'Config harus memiliki field "pages"' }
    $pretty = $obj | ConvertTo-Json -Depth 30
    $dir = Split-Path -Parent $Path
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    if (Test-Path -LiteralPath $Path) {
        Copy-Item -LiteralPath $Path -Destination "$Path.bak" -Force
    }
    [System.IO.File]::WriteAllText($Path, $pretty, (New-Object System.Text.UTF8Encoding($false)))
    return $obj
}

function Get-LanIpAddress {
    try {
        $route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
            Sort-Object RouteMetric | Select-Object -First 1
        if ($route) {
            $addr = Get-NetIPAddress -InterfaceIndex $route.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
                Select-Object -First 1
            if ($addr -and $addr.IPAddress) { return $addr.IPAddress }
        }
    } catch { }
    try {
        $entry = [System.Net.Dns]::GetHostEntry([System.Net.Dns]::GetHostName())
        $ip = $entry.AddressList |
            Where-Object { $_.AddressFamily -eq 'InterNetwork' -and -not [System.Net.IPAddress]::IsLoopback($_) } |
            Select-Object -First 1
        if ($ip) { return $ip.ToString() }
    } catch { }
    return '127.0.0.1'
}
