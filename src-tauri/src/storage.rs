//! Хранение данных: JSON-разделы (core, docs, sales-ГГГГ-ММ), атомарная запись, .bak и ежедневные копии.

use serde_json::{Map, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

const KEEP_BACKUPS: usize = 30;

pub struct Store {
    pub dir: PathBuf,
}

/// Допустимые имена разделов: core, docs, sales-ГГГГ-ММ
pub fn valid_part(p: &str) -> bool {
    if p == "core" || p == "docs" {
        return true;
    }
    let b = p.as_bytes();
    p.len() == 13
        && p.starts_with("sales-")
        && b[6..10].iter().all(u8::is_ascii_digit)
        && b[10] == b'-'
        && b[11..13].iter().all(u8::is_ascii_digit)
}

/// Запись через временный файл: при сбое питания прежний файл остаётся целым
pub fn atomic_write(path: &Path, data: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)
}

fn exe_dir() -> Option<PathBuf> {
    std::env::current_exe().ok()?.parent().map(|p| p.to_path_buf())
}

fn default_dir() -> PathBuf {
    // Переносная версия: файл portable.txt рядом с программой — данные хранятся рядом
    if let Some(d) = exe_dir() {
        if d.join("portable.txt").exists() {
            return d.join("data");
        }
    }
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(not(windows))]
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")));
    base.unwrap_or_else(|| PathBuf::from(".")).join("FrontPOS Lite").join("data")
}

impl Store {
    pub fn open() -> Result<Self, String> {
        let dir = std::env::var_os("FRONTPOS_DATA").map(PathBuf::from).unwrap_or_else(default_dir);
        fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать папку данных {}: {e}", dir.display()))?;
        let st = Store { dir };
        st.migrate_legacy();
        Ok(st)
    }

    /// Первый запуск версии 2: переносим данные прежней версии (Electron), если они есть
    fn migrate_legacy(&self) {
        if self.file("core").exists() {
            return;
        }
        #[cfg(windows)]
        let base = std::env::var_os("APPDATA").map(PathBuf::from);
        #[cfg(not(windows))]
        let base: Option<PathBuf> = None;
        let Some(base) = base else { return };
        let candidates = [
            base.join("FrontPOS Lite"),
            base.join("frontpos-lite").join("data"),
            base.join("frontpos-lite"),
            base.join("FrontPOS Lite").join("storage"),
        ];
        for c in candidates {
            if c == self.dir || !c.join("core.json").exists() {
                continue;
            }
            if let Ok(rd) = fs::read_dir(&c) {
                for e in rd.flatten() {
                    let n = e.file_name().to_string_lossy().to_string();
                    if let Some(part) = n.strip_suffix(".json") {
                        if valid_part(part) {
                            let _ = fs::copy(e.path(), self.dir.join(&n));
                        }
                    }
                }
            }
            return;
        }
    }

    fn file(&self, part: &str) -> PathBuf {
        self.dir.join(format!("{part}.json"))
    }

    fn read_part(&self, part: &str) -> Option<Value> {
        let main = self.file(part);
        let bak = main.with_extension("json.bak");
        for p in [main, bak] {
            if let Ok(s) = fs::read_to_string(&p) {
                if let Ok(v) = serde_json::from_str::<Value>(s.trim_start_matches('\u{feff}')) {
                    return Some(v);
                }
            }
        }
        None
    }

    pub fn load(&self) -> Result<Value, String> {
        let mut sales = Map::new();
        if let Ok(rd) = fs::read_dir(&self.dir) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if let Some(part) = name.strip_suffix(".json") {
                    if part.starts_with("sales-") && valid_part(part) {
                        if let Some(v) = self.read_part(part) {
                            sales.insert(part[6..].to_string(), v);
                        }
                    }
                }
            }
        }
        Ok(serde_json::json!({
            "core": self.read_part("core"),
            "docs": self.read_part("docs"),
            "sales": Value::Object(sales)
        }))
    }

    pub fn save(&self, part: &str, json: &str) -> Result<(), String> {
        if !valid_part(part) {
            return Err(format!("Недопустимый раздел данных: {part}"));
        }
        serde_json::from_str::<Value>(json).map_err(|e| format!("Повреждённые данные ({part}): {e}"))?;
        let path = self.file(part);
        if path.exists() {
            let _ = fs::copy(&path, path.with_extension("json.bak"));
        }
        atomic_write(&path, json.as_bytes()).map_err(|e| format!("Не удалось сохранить {part}: {e}"))
    }

    pub fn wipe(&self) -> Result<(), String> {
        // перед сбросом — обязательная копия
        self.backup(true)?;
        if let Ok(rd) = fs::read_dir(&self.dir) {
            for e in rd.flatten() {
                let n = e.file_name().to_string_lossy().to_string();
                if n.ends_with(".json") || n.ends_with(".json.bak") {
                    let _ = fs::remove_file(e.path());
                }
            }
        }
        Ok(())
    }

    /// Копия всех разделов в backups/ГГГГ-ММ-ДД (раз в день или принудительно)
    pub fn backup(&self, force: bool) -> Result<PathBuf, String> {
        let root = self.dir.join("backups");
        let day = today();
        let mut target = root.join(&day);
        if target.exists() && !force {
            return Ok(target);
        }
        if force {
            target = root.join(format!("{day}-{}", now_hms()));
        }
        let files: Vec<PathBuf> = fs::read_dir(&self.dir)
            .map_err(|e| e.to_string())?
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.extension().map(|x| x == "json").unwrap_or(false))
            .collect();
        if files.is_empty() {
            return Ok(target);
        }
        fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        for f in files {
            if let Some(n) = f.file_name() {
                fs::copy(&f, target.join(n)).map_err(|e| e.to_string())?;
            }
        }
        // храним последние KEEP_BACKUPS копий
        let mut all: Vec<PathBuf> = fs::read_dir(&root).map_err(|e| e.to_string())?.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        all.sort();
        while all.len() > KEEP_BACKUPS {
            let old = all.remove(0);
            let _ = fs::remove_dir_all(old);
        }
        Ok(target)
    }
}

// --- дата без внешних зависимостей (локальное время не важно: копия раз в сутки по UTC) ---
fn civil(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + if m <= 2 { 1 } else { 0 }, m, d)
}
fn secs() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}
fn today() -> String {
    let (y, m, d) = civil(secs().div_euclid(86_400));
    format!("{y:04}-{m:02}-{d:02}")
}
fn now_hms() -> String {
    let s = secs().rem_euclid(86_400);
    format!("{:02}{:02}{:02}", s / 3600, s % 3600 / 60, s % 60)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parts() {
        assert!(valid_part("core"));
        assert!(valid_part("sales-2026-12"));
        assert!(!valid_part("sales-2026-1"));
        assert!(!valid_part("../core"));
        assert!(!valid_part("sales-2026-12/../../x"));
    }
    #[test]
    fn dates() {
        assert_eq!(civil(0), (1970, 1, 1));
        assert_eq!(civil(20_816), (2026, 12, 29));
    }
    #[test]
    fn roundtrip() {
        let dir = std::env::temp_dir().join(format!("fp-test-{}", secs()));
        std::env::set_var("FRONTPOS_DATA", &dir);
        let s = Store::open().unwrap();
        s.save("core", r#"{"a":1}"#).unwrap();
        s.save("sales-2026-12", "[1,2]").unwrap();
        s.save("core", r#"{"a":2}"#).unwrap();
        assert!(s.save("core", "{broken").is_err());
        let v = s.load().unwrap();
        assert_eq!(v["core"]["a"], 2);
        assert_eq!(v["sales"]["2026-12"][1], 2);
        // повреждён основной файл — читаем .bak
        fs::write(dir.join("core.json"), "{oops").unwrap();
        assert_eq!(s.load().unwrap()["core"]["a"], 1);
        assert!(s.backup(true).unwrap().exists());
        s.wipe().unwrap();
        assert!(s.load().unwrap()["core"].is_null());
        let _ = fs::remove_dir_all(dir);
    }
}
