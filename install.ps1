$ErrorActionPreference = "Stop"

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js and npm/npx are required. Install them from https://nodejs.org/."
    exit 1
}

# Installs every skill into every agent currently supported by the Skills CLI.
& npx --yes skills add spokospace/skills --global --all --yes
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
