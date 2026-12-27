# Helia

Helia is a Windows desktop app for managing up to 20 Muse profiles. Each profile has a separate WebView2 data directory. Helia opens one Muse view at a time.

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

The release binary is written to `target/release/helia.exe`. The application identifier and saved profile IDs determine where existing WebView2 data is loaded. Keep them stable across upgrades.

DM Sans is distributed under the [SIL Open Font License](ui/fonts/OFL.txt).
