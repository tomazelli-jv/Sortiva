# Executar na estacao do administrador. Nao publicar.
$ErrorActionPreference = 'Stop'
$secret = Read-Host 'Senha nova e exclusiva (minimo de 20 caracteres aleatorios)' -AsSecureString
if ($secret.Length -lt 20) { throw 'Use uma senha aleatoria longa gerada no gerenciador de senhas.' }
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
$sha = [Security.Cryptography.SHA256]::Create()
try {
  $bytes = [Text.Encoding]::UTF8.GetBytes([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))
  $hash = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()
  Write-Output ('ADMIN_PRODUCTION_SHA256=' + $hash)
} finally {
  if ($bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
  $sha.Dispose()
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  $secret.Dispose()
}
