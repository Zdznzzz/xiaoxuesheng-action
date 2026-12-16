# 下载三角洲官方物资素材（1659 件原版物资）
# 来源：g.aitags.cn/material -> playerhub.df.qq.com
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'

$catalog = 'D:\xiaoxuesheng-action\_samples\df-catalog\catalog.csv'
$out = 'D:\xiaoxuesheng-action\godot\assets\ui\loot'
New-Item -ItemType Directory -Force -Path $out | Out-Null

$items = Import-Csv $catalog | Where-Object { $_.Cat -eq '原版物资' }
Write-Output "待处理: $($items.Count) 件"

$ok = 0; $skip = 0; $fail = @()
foreach ($it in $items) {
    $f = Join-Path $out ($it.Id + '.png')

    # 已存在且大小合理则跳过
    if (Test-Path $f) {
        $len = (Get-Item $f).Length
        if ($len -gt 2000) { $skip++; continue }
    }

    $code = curl.exe -s -m 30 -o $f -w "%{http_code}" -H "Referer: https://g.aitags.cn/" $it.Url 2>$null
    if ($code -eq '200' -and (Test-Path $f) -and (Get-Item $f).Length -gt 2000) {
        $ok++
    } else {
        $fail += $it.Id
        Remove-Item $f -Force -ErrorAction SilentlyContinue
    }
}

Write-Output "新下载 $ok，已存在跳过 $skip，失败 $($fail.Count)"
if ($fail.Count -gt 0) {
    $fail | Out-File (Join-Path $out '_failed.txt') -Encoding UTF8
    Write-Output "失败清单已写入 _failed.txt"
}
Write-Output "目录 PNG 总数: $((Get-ChildItem $out -Filter *.png).Count)"
