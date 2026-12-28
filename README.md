# Helia

Helia is a Windows desktop app for managing up to 20 Muse profiles. Each profile has a separate WebView2 data directory. Helia opens one Muse view at a time.

## Install or update on Windows x64

1. Install the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) if it is missing.
2. Open the [latest GitHub release](https://github.com/Nixaveta/Helia/releases/latest) and download the Windows x64 executable and its matching SHA-256 file under **Assets**.
3. Compare the PowerShell output below with the first field in the accompanying `.sha256` file. Use the downloaded version number in the filename.

   ```powershell
   Get-FileHash .\Helia-1.1.2-Windows-x64.exe -Algorithm SHA256
   ```

4. Close any running copy of Helia, then launch the new executable under the same Windows user. Keep the existing application data when updating.

Starting with 1.1.0, the Windows x64 release checks GitHub for a newer stable release at startup. Keep the EXE in a writable folder. Helia checks its SHA-256 against the latest release checksum and replaces the portable EXE under the same filename. The new version runs on the next launch. A backup with the suffix `.helia-previous` stays beside the EXE. If offline, Helia tries again on the next launch.

Open **About Helia** with the information button at the top of either sidebar to see the running version, the latest check time and the result. **Check for updates** retries the same automatic download and installation. An amber information button indicates a failed check.

## Using Helia

1. Run the Windows executable with Microsoft Edge WebView2 Runtime installed. Helia starts maximized. Use Restore Down in the title bar to resize the window.
2. Click **Add account**, choose a name, and sign in on the Muse page.
3. Click any account to switch. Choose your side chat in Muse. Open **Search accounts** to filter by name, or hover over a row to pin or edit it.
4. Choose **Sort** to order by name, usage or upcoming reset within each group. Pinned profiles stay above the others. Compact mode shows only account names. Expand the sidebar to see usage and reset dates.

The counter shows occupied slots. At 20 profiles, creation is disabled. Existing profiles, including profiles from earlier versions, remain accessible. Editing the name keeps the same browser profile. Muse can require sign-in again when a session expires.

Helia checks usage five seconds after opening an account and retries once after a failed check. The number shows the percentage **used**. A previous reading is marked **Last known** when the refresh fails.

Open **Settings → Usage** in Muse for a few seconds to refresh the weekly reset date and additional token balance. Helia checks the visible English panel every two seconds. It infers the year from the local calendar near the observation date. **Reset soonest** places missing and past dates last, with ties sorted by name. Reopen Usage when you see **Needs refresh**. Hover over a profile or edit it to see the last check and separate additional token balance.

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
.\scripts\build.ps1
```

The script checks that the Cargo and Tauri versions match, runs formatting and tests, and writes the x64 executable and its SHA-256 checksum to `target/dist/` by default. GitHub Actions uploads both files together for pull requests, default branch updates, version tags starting with `v`, and manual runs.

For a new release, update the versions in `Cargo.toml` and `tauri.conf.json`, refresh `Cargo.lock` with `cargo check`, and run the packaging script. Test the executable on Windows by switching profiles, restarting, and checking the pinned account and usage display. Push a matching version tag such as `v1.0.1` on the tested commit. The Windows workflow verifies the checksum and publishes both files to GitHub Releases.

## Credits

DM Sans is distributed under the [SIL Open Font License](ui/fonts/OFL.txt).
