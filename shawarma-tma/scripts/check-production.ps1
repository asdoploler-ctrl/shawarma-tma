$ErrorActionPreference = 'Stop'

$baseUrl = (Read-Host 'Production origin, e.g. https://shawarma-tma-eta.vercel.app').TrimEnd('/')
if ($baseUrl -notmatch '^https://[^/]+$') {
  throw 'Нужен корневой HTTPS-адрес production-деплоя.'
}

$client = [System.Net.Http.HttpClient]::new()
function Invoke-ApiCheck([string]$path, [string]$authorization = '') {
  $request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, "$baseUrl$path")
  if ($authorization) { $null = $request.Headers.TryAddWithoutValidation('Authorization', $authorization) }
  try {
    $response = $client.SendAsync($request).GetAwaiter().GetResult()
    $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    return [pscustomobject]@{ Status = [int]$response.StatusCode; Body = $body; ContentType = $response.Content.Headers.ContentType.MediaType }
  } finally {
    $request.Dispose()
    if ($response) { $response.Dispose() }
  }
}

function Read-HiddenValue([string]$prompt) {
  $secure = Read-Host $prompt -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function Report-Status([string]$label, [string]$actual, [string]$expected) {
  $result = if ($actual -eq $expected) { 'OK' } else { 'FAIL' }
  Write-Host "$result $label`: ожидался HTTP $expected, получен $actual"
  return ($actual -eq $expected)
}

$passed = $true
$noAuth = Invoke-ApiCheck '/api/me'
$passed = (Report-Status 'Без initData' $noAuth.Status '401') -and $passed

$mock = Invoke-ApiCheck '/api/me' 'mock {"id":1,"first_name":"x"}'
$passed = (Report-Status 'Mock на production' $mock.Status '401') -and $passed

$spa = Invoke-ApiCheck '/orders/1'
$passed = (Report-Status 'SPA-маршрут /orders/1' $spa.Status '200') -and $passed
if ($spa.ContentType -notlike 'text/html*') { Write-Host 'FAIL /orders/1 должен вернуть HTML'; $passed = $false }

$unknown = Invoke-ApiCheck '/api/nope'
$passed = (Report-Status 'Несуществующий API' $unknown.Status '404') -and $passed

$operatorInit = Read-HiddenValue 'Вставь initData оператора (ввод скрыт)'
$valid = Invoke-ApiCheck '/api/me' "tma $operatorInit"
$passed = (Report-Status 'Подписанный initData оператора' $valid.Status '200') -and $passed

$fakeInit = [regex]::Replace($operatorInit, '(%22id%22%3A)(\d+)', [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $match.Groups[1].Value + '1' + $match.Groups[2].Value }, 1)
if ($fakeInit -eq $operatorInit) { throw 'Не найдено кодированное поле id для проверки подделки.' }
$fake = Invoke-ApiCheck '/api/me' "tma $fakeInit"
$passed = (Report-Status 'Изменённый id' $fake.Status '401') -and $passed

$withoutHash = [regex]::Replace($operatorInit, '(^|&)hash=[^&]*', '', 1)
if ($withoutHash -eq $operatorInit) { throw 'В initData не найден параметр hash.' }
$noHash = Invoke-ApiCheck '/api/me' "tma $withoutHash"
$passed = (Report-Status 'initData без hash' $noHash.Status '401') -and $passed

$clientInit = Read-HiddenValue 'Вставь initData второго, НЕ операторского аккаунта (ввод скрыт)'
$forbidden = Invoke-ApiCheck '/api/orders?scope=all' "tma $clientInit"
$passed = (Report-Status 'Клиентский доступ к операторской ленте' $forbidden.Status '403') -and $passed

$client.Dispose()
$operatorInit = $null
$fakeInit = $null
$withoutHash = $null
$clientInit = $null
if (-not $passed) { exit 1 }
Write-Host 'Проверки завершены успешно. initData не выводился и не сохранялся в файл.'
