use std::path::Path;

/// Windows device names that are invalid as file stems, case-insensitively.
const WINDOWS_RESERVED: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Longest sanitized name in bytes; leaves headroom for " (NNN)" dedupe suffixes
/// under the usual 255-byte filesystem limit.
const MAX_NAME_BYTES: usize = 180;

/// Keeps only a name that is valid on every target filesystem (APFS, NTFS,
/// exFAT): no separators, no Windows-forbidden characters, no reserved device
/// stems, no trailing dots/spaces, bounded length. Files upload fine with any
/// name, so this must never reject — only rewrite.
pub fn sanitize(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned
        .trim()
        .trim_start_matches('.')
        .trim_end_matches([' ', '.']);
    if trimmed.is_empty() {
        return "fichier".to_string();
    }

    let bounded = truncate_keeping_extension(trimmed, MAX_NAME_BYTES);

    let stem = bounded.rsplit_once('.').map_or(bounded.as_str(), |(s, _)| s);
    if WINDOWS_RESERVED
        .iter()
        .any(|r| stem.eq_ignore_ascii_case(r))
    {
        return format!("_{bounded}");
    }
    bounded
}

/// Truncates on a char boundary while preserving a short extension.
fn truncate_keeping_extension(name: &str, max_bytes: usize) -> String {
    if name.len() <= max_bytes {
        return name.to_string();
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() && e.len() <= 16 => (s, format!(".{e}")),
        _ => (name, String::new()),
    };
    let budget = max_bytes.saturating_sub(ext.len()).max(1);
    let mut cut = budget.min(stem.len());
    while cut > 0 && !stem.is_char_boundary(cut) {
        cut -= 1;
    }
    format!("{}{ext}", &stem[..cut])
}

/// Returns a name that does not collide inside `dir`: "movie.mp4" -> "movie (1).mp4".
/// Callers must serialize dedupe + rename (see `AppState::inbox_name_lock`) —
/// the existence check alone is not atomic.
pub fn dedupe_in_dir(dir: &Path, name: &str) -> String {
    if !dir.join(name).exists() {
        return name.to_string();
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")),
        _ => (name.to_string(), String::new()),
    };
    for i in 1..10_000 {
        let candidate = format!("{stem} ({i}){ext}");
        if !dir.join(&candidate).exists() {
            return candidate;
        }
    }
    format!("{stem}-{}{ext}", uuid::Uuid::new_v4())
}
