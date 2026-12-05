param(
  [int]$Port = 8088,
  [string]$Root = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
$mimeMap = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.ico'  = 'image/x-icon'
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
Write-Output "VectorCraft Studio server listening at http://127.0.0.1:$Port/"

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $requestLine = $reader.ReadLine()
      if ([string]::IsNullOrEmpty($requestLine)) {
        $client.Close()
        continue
      }
      # Drain headers
      while ($true) {
        $hdr = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($hdr)) { break }
      }

      $parts = $requestLine.Split(' ')
      $rawPath = if ($parts.Length -ge 2) { $parts[1].Split('?')[0] } else { '/' }
      $relPath = [System.Uri]::UnescapeDataString($rawPath).TrimStart('/')
      if ([string]::IsNullOrEmpty($relPath)) { $relPath = 'index.html' }

      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $relPath))
      $rootFull = [System.IO.Path]::GetFullPath($Root)

      if ($fullPath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $fullPath -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
        $mime = if ($mimeMap.ContainsKey($ext)) { $mimeMap[$ext] } else { 'application/octet-stream' }
        $body = [System.IO.File]::ReadAllBytes($fullPath)
        $headerStr = "HTTP/1.1 200 OK`r`nContent-Type: $mime`r`nContent-Length: $($body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
        $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerStr)
        $stream.Write($headerBytes, 0, $headerBytes.Length)
        $stream.Write($body, 0, $body.Length)
      } else {
        $msg = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
        $headerStr = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($msg.Length)`r`nConnection: close`r`n`r`n"
        $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerStr)
        $stream.Write($headerBytes, 0, $headerBytes.Length)
        $stream.Write($msg, 0, $msg.Length)
      }
      $stream.Flush()
    } catch {
      # Ignore transient client disconnect
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
