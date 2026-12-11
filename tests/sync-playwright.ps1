# Copy this tests folder to the Playwright MCP container's data folder (/data/output/tests/awesome-vtt inside the container; the MCP only reads files under /data/output),
# so browser_run_code_unsafe can load the test files by filename. Run from Windows (SMB) after changing a test.
# Also writes run/<test>.pw.js for every Foundry test: join-table + that test in ONE call, for when the MCP doesn't keep
# the page between calls (it then starts each call on about:blank).
$ErrorActionPreference = "Stop"
$dest = "\\192.168.1.4\appdata\playwright-mcp\output\tests\awesome-vtt"
New-Item -ItemType Directory -Force $dest | Out-Null
robocopy $PSScriptRoot $dest /MIR /XF sync-playwright.ps1 /XD run /NFL /NDL /NJH /NJS /NP | Out-Null
if ( $LASTEXITCODE -ge 8 ) { throw "robocopy failed ($LASTEXITCODE)" }

$foundry = Join-Path $PSScriptRoot "foundry"
$run = Join-Path $dest "run"
if ( Test-Path $run ) { Remove-Item -Recurse -Force $run }
New-Item -ItemType Directory -Force $run | Out-Null
$join = [IO.File]::ReadAllText((Join-Path $foundry "join-table.pw.js")).Trim()
$helpers = [IO.File]::ReadAllText((Join-Path $foundry "lib\helpers.js")).Trim()
foreach ( $f in Get-ChildItem $foundry -Filter *.pw.js ) {
  if ( $f.Name -in @("join-table.pw.js", "setup-world.pw.js") ) { continue }
  $test = [IO.File]::ReadAllText($f.FullName).Trim()
  # The test gets (page, helpers); the older baseline tests take only the page and build their own.
  $body = "async page => {`n  const join = $join;`n  const helpers = $helpers;`n  const test = $test;`n  const t0 = Date.now();`n  const joined = await join(page);`n  const t1 = Date.now();`n  const h = await helpers(page);`n  await h.log(`"$($f.Name) joined in `" + (t1 - t0) + `" ms `" + JSON.stringify(joined.phases));`n  const out = await test(page, h);`n  return { joinMs: t1 - t0, testMs: Date.now() - t1, ...out };`n}`n"
  [IO.File]::WriteAllText((Join-Path $run $f.Name), $body, [Text.UTF8Encoding]::new($false))
}
Write-Output "Synced to $dest"
exit 0
