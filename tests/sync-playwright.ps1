# Copy this tests folder to the Playwright MCP container's data folder (/data/output/tests/awesome-vtt inside the container; the MCP only reads files under /data/output),
# so browser_run_code_unsafe can load the test files by filename. Run from Windows (SMB) after changing a test.
$ErrorActionPreference = "Stop"
$dest = "\\192.168.1.4\appdata\playwright-mcp\output\tests\awesome-vtt"
New-Item -ItemType Directory -Force $dest | Out-Null
robocopy $PSScriptRoot $dest /MIR /XF sync-playwright.ps1 /NFL /NDL /NJH /NJS /NP | Out-Null
if ( $LASTEXITCODE -ge 8 ) { throw "robocopy failed ($LASTEXITCODE)" }
Write-Output "Synced to $dest"
exit 0
