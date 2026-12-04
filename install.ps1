$dest = "$env:USERPROFILE\.claude\skills"
$src  = "$PSScriptRoot\skills"

New-Item -ItemType Directory -Force $dest | Out-Null

Get-ChildItem -Path $src -Directory | ForEach-Object {
    $target = Join-Path $dest $_.Name
    # Replace, not merge: Copy-Item into an existing folder would nest the new copy inside the old one.
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
    Copy-Item -Path $_.FullName -Destination $target -Recurse -Force
    Write-Host "Installed: $($_.Name)"
}

Write-Host "Done. Restart Claude Code to pick up new skills."
