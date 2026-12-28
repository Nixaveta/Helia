use reqwest::Client;
use semver::Version;
use sha2::{Digest, Sha256};
use std::{error::Error, fs, io::Write, path::Path, time::Duration};

const RELEASES: &str = "https://github.com/Nixaveta/Helia/releases";
const MAX_BINARY: usize = 64 * 1024 * 1024;
type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

fn parse_release(checksum: &str) -> Option<(Version, &str)> {
    let mut fields = checksum.split_whitespace();
    let hash = fields.next()?;
    let name = fields.next()?;
    if fields.next().is_some() || hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let version = Version::parse(
        name.strip_prefix("Helia-")?
            .strip_suffix("-Windows-x64.exe")?,
    )
    .ok()?;
    if !version.pre.is_empty() || !version.build.is_empty() {
        return None;
    }
    Some((version, hash))
}

async fn download(client: &Client, url: String, limit: usize) -> Result<Vec<u8>> {
    let mut response = client.get(url).send().await?.error_for_status()?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if chunk.len() > limit - bytes.len() {
            return Err("Release asset too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

fn checksum(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn install(exe: &Path, bytes: &[u8], hash: &str) -> Result<()> {
    if !bytes.starts_with(b"MZ") || !checksum(bytes).eq_ignore_ascii_case(hash) {
        return Err("Invalid Windows release".into());
    }
    let directory = exe.parent().ok_or("Missing executable directory")?;
    let mut staged = tempfile::NamedTempFile::new_in(directory)?;
    staged.write_all(bytes)?;
    staged.as_file().sync_all()?;
    let staged = staged.into_temp_path();

    // Windows allows moving a running image. Keep one fallback beside the portable EXE.
    let backup = exe.with_extension("exe.helia-previous");
    fs::rename(exe, &backup)?;
    if let Err(error) = staged.persist_noclobber(exe) {
        fs::rename(backup, exe)?;
        return Err(error.into());
    }
    Ok(())
}

pub async fn check() -> Result<Option<Version>> {
    let client = Client::builder()
        .https_only(true)
        .timeout(Duration::from_secs(90))
        .user_agent(concat!("Helia/", env!("CARGO_PKG_VERSION")))
        .build()?;
    // GitHub redirects /latest to the published tag. Pin both assets to that tag.
    let latest = client
        .get(format!("{RELEASES}/latest"))
        .send()
        .await?
        .error_for_status()?;
    let tag = latest
        .url()
        .as_str()
        .strip_prefix(&format!("{RELEASES}/tag/v"))
        .ok_or("Unexpected release URL")?;
    let version = Version::parse(tag)?;
    if !version.pre.is_empty() || !version.build.is_empty() {
        return Err("Unexpected release channel".into());
    }
    if version <= Version::parse(env!("CARGO_PKG_VERSION"))? {
        return Ok(None);
    }
    let exe = std::env::current_exe()?;
    let lock = fs::File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(exe.with_extension("exe.helia-update.lock"))?;
    lock.try_lock()?;
    let url = format!("{RELEASES}/download/v{version}/Helia-{version}-Windows-x64.exe");
    let metadata = download(&client, format!("{url}.sha256"), 512).await?;
    let (asset_version, hash) =
        parse_release(std::str::from_utf8(&metadata)?).ok_or("Invalid checksum file")?;
    if version != asset_version {
        return Err("Unexpected checksum version".into());
    }
    let bytes = download(&client, url, MAX_BINARY).await?;
    install(&exe, &bytes, hash)?;
    Ok(Some(version))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_stable_windows_assets_are_accepted() {
        let hash = "A".repeat(64);
        let checksum = format!("{hash}  Helia-1.12.0-Windows-x64.exe\n");
        let (version, _) = parse_release(&checksum).unwrap();
        assert!(version > Version::new(1, 9, 0));
        for invalid in ["1.12.0-beta", "../2.0.0", "1.0.0+dev"] {
            assert!(parse_release(&checksum.replace("1.12.0", invalid)).is_none());
        }
        assert!(parse_release(&checksum.replace("x64", "arm64")).is_none());
        assert!(parse_release(&checksum[1..]).is_none());
    }

    #[test]
    #[cfg(windows)]
    fn replace_running_image() {
        use std::process::{Command, Stdio};
        if std::env::var_os("HELIA_TEST_CHILD").is_some() {
            let mut input = String::new();
            std::io::stdin().read_line(&mut input).unwrap();
            return;
        }
        let directory = tempfile::tempdir().unwrap();
        let exe = directory.path().join("Portable Helia.exe");
        fs::copy(std::env::current_exe().unwrap(), &exe).unwrap();
        let mut child = Command::new(&exe)
            .args(["--exact", "update::tests::replace_running_image"])
            .env("HELIA_TEST_CHILD", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let bytes = b"MZreplacement";
        let result = install(&exe, bytes, &checksum(bytes));
        assert!(child.try_wait().unwrap().is_none());
        assert!(child.wait().unwrap().success());
        result.unwrap();
        assert_eq!(fs::read(exe).unwrap(), bytes);
    }

    #[test]
    fn bad_digest_preserves_current_exe_and_valid_update_keeps_backup() {
        let directory = tempfile::tempdir().unwrap();
        let exe = directory.path().join("Custom name.exe");
        fs::write(&exe, b"old").unwrap();
        let bytes = b"MZnew";
        let hash = checksum(bytes).to_uppercase();
        assert!(install(&exe, b"MZbroken", &hash).is_err());
        assert_eq!(fs::read(&exe).unwrap(), b"old");
        install(&exe, bytes, &hash).unwrap();
        assert_eq!(fs::read(&exe).unwrap(), bytes);
        assert_eq!(
            fs::read(exe.with_extension("exe.helia-previous")).unwrap(),
            b"old"
        );
    }
}
