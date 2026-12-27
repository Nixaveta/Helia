# Helia

Helia is a Windows desktop app for managing up to 20 Muse profiles. Each profile has a separate WebView2 data directory. Helia opens one Muse view at a time.

## Install or update on Windows x64

1. Install the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) if it is missing.
2. Open [Windows builds](https://github.com/Nixaveta/Helia/actions/workflows/windows.yml), choose a successful run for the version you want, and download **Helia-Windows-x64** under **Artifacts**. GitHub requires sign-in for workflow downloads.
3. Extract the ZIP. Compare the PowerShell output below with the first field in the accompanying `.sha256` file. Use the downloaded version number in the filename.

   ```powershell
   Get-FileHash .\Helia-1.0.1-Windows-x64.exe -Algorithm SHA256
   ```

4. Close any running copy of Helia, then launch the new executable under the same Windows user. Keep the existing application data when updating.

## Using Helia

1. Run the Windows executable with Microsoft Edge WebView2 Runtime installed.
2. Click **Add account**, choose a name and color, and sign in on the Muse page.
3. Click any account to switch. Choose your side chat in Muse. Open **Search accounts** to filter by name, or hover over a row to pin or edit it.
4. Use the sidebar toggle to give Muse more space. Hover over an avatar to see the account name.

The counter shows occupied slots. At 20 profiles, creation is disabled. Existing profiles, including profiles from earlier versions, remain accessible. Editing the name or color keeps the same browser profile. Muse can require sign-in again when a session expires.

Helia checks usage five seconds after opening an account and retries once after a failed check. The number and ring show the percentage **used**. A previous reading is marked **Last known** when the refresh fails. Muse can change its subscription response, so verify unexpected readings in Muse.

## Windows development

Install stable Rust for MSVC, Visual Studio Build Tools with C++ and the Windows SDK, and WebView2 Runtime. Node.js 22 or newer runs the JavaScript tests. The frontend uses static HTML, CSS, and JavaScript.

From the repository root:

```powershell
cargo run --locked
cargo fmt --check
cargo test --locked
node --test tests/usage.test.cjs
cargo build --release --locked
```

The plain Cargo release binary is written to `target/release/helia.exe`. The application identifier and saved profile IDs determine where existing WebView2 data is loaded. Keep them stable across upgrades.

### Build a distributable package

Run the same checks and packaging steps as Windows CI from PowerShell.

```powershell
rustup component add rustfmt
rustup target add x86_64-pc-windows-msvc
.\scriptsuild.ps1
```

The script checks that the Cargo and Tauri versions match, runs formatting and tests, and writes the x64 executable and its SHA-256 checksum to `target/dist/` by default. GitHub Actions uploads both files together for pull requests, default branch updates, version tags starting with `v`, and manual runs.

For a new release, update the versions in `Cargo.toml` and `tauri.conf.json`, refresh `Cargo.lock` with `cargo check`, and run the packaging script. Test the executable on Windows by switching profiles, restarting, and checking the pinned account and usage display. Attach the executable and checksum from the same build to the GitHub release.

## Credits

DM Sans is distributed under the [SIL Open Font License](ui/fonts/OFL.txt).
