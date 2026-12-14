# Runs in a child scope: `irm ... | iex` executes in the caller's session, where `exit`
# would close the caller's window and `$ErrorActionPreference` would outlive the script.
& {
    $ErrorActionPreference = "Stop"

    if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
        throw "Node.js and npm/npx are required. Install them from https://nodejs.org/."
    }

    # Installs every skill into every agent currently supported by the Skills CLI.
    & npx --yes skills add spokospace/skills --global --all --yes
    if ($LASTEXITCODE -ne 0) {
        throw "Skills CLI failed with exit code $LASTEXITCODE."
    }
}
