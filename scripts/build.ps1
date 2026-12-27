$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $metadata = cargo metadata --locked --no-deps --format-version 1 | ConvertFrom-Json
    if ($LASTEXITCODE) { throw 'Cannot read Cargo metadata' }
    $version = ($metadata.packages | Where-Object name -eq 'helia').version
    $config = Get-Content tauri.conf.json -Raw | ConvertFrom-Json
    if (!$version -or $version -ne $config.version) {
        throw 'Cargo and Tauri versions must match'
    }

    cargo fmt --check
    if ($LASTEXITCODE) { throw 'Rust formatting failed' }
    cargo test --locked
    if ($LASTEXITCODE) { throw 'Rust tests failed' }
    node --test tests/usage.test.cjs
    if ($LASTEXITCODE) { throw 'JavaScript tests failed' }

    $target = 'x86_64-pc-windows-msvc'
    cargo build --locked --release --target $target
    if ($LASTEXITCODE) { throw 'Windows build failed' }

    $output = Join-Path $metadata.target_directory 'dist'
    New-Item -ItemType Directory -Force -Path $output | Out-Null
    $name = "Helia-$version-Windows-x64.exe"
    $exe = Join-Path $output $name
    Copy-Item (Join-Path $metadata.target_directory "$target/release/helia.exe") $exe
    $hash = (Get-FileHash $exe -Algorithm SHA256).Hash
    "$hash  $name`n" | Set-Content -NoNewline "$exe.sha256" -Encoding ascii
    Write-Host "Built $exe"
} finally {
    Pop-Location
}
