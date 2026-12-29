//! Печать ESC/POS: напрямую в очередь принтера Windows (RAW) или по сети (порт 9100).

use std::io::Write;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

pub fn net(host: &str, port: u16, bytes: &[u8]) -> Result<(), String> {
    let host = host.trim();
    if host.is_empty() {
        return Err("Не указан адрес принтера".into());
    }
    let addr = (host, port)
        .to_socket_addrs()
        .map_err(|e| format!("Адрес {host}:{port} не найден: {e}"))?
        .next()
        .ok_or_else(|| format!("Адрес {host}:{port} не найден"))?;
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(4))
        .map_err(|e| format!("Принтер {host}:{port} не отвечает: {e}"))?;
    s.set_write_timeout(Some(Duration::from_secs(8))).ok();
    s.write_all(bytes).map_err(|e| format!("Ошибка передачи: {e}"))?;
    s.flush().ok();
    let _ = s.shutdown(std::net::Shutdown::Write);
    Ok(())
}

#[cfg(not(windows))]
pub fn list() -> Result<Vec<String>, String> {
    Ok(vec![])
}

#[cfg(not(windows))]
pub fn raw(_printer: &str, _bytes: &[u8]) -> Result<(), String> {
    Err("Прямая печать в принтер доступна только в Windows".into())
}

#[cfg(windows)]
mod win {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::{GetLastError, HANDLE};
    use windows_sys::Win32::Graphics::Printing::*;

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }
    unsafe fn from_wide(p: *const u16) -> String {
        if p.is_null() {
            return String::new();
        }
        let mut n = 0;
        while *p.add(n) != 0 {
            n += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(p, n))
    }

    pub fn list() -> Result<Vec<String>, String> {
        unsafe {
            let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
            let (mut need, mut count) = (0u32, 0u32);
            EnumPrintersW(flags, null(), 4, null_mut(), 0, &mut need, &mut count);
            if need == 0 {
                return Ok(vec![]);
            }
            let mut buf = vec![0u8; need as usize];
            if EnumPrintersW(flags, null(), 4, buf.as_mut_ptr(), need, &mut need, &mut count) == 0 {
                return Err(format!("Не удалось получить список принтеров (код {})", GetLastError()));
            }
            let items = std::slice::from_raw_parts(buf.as_ptr() as *const PRINTER_INFO_4W, count as usize);
            let mut out: Vec<String> = items.iter().map(|i| from_wide(i.pPrinterName)).filter(|s| !s.is_empty()).collect();
            out.sort();
            Ok(out)
        }
    }

    pub fn raw(printer: &str, bytes: &[u8]) -> Result<(), String> {
        unsafe {
            let name = wide(printer);
            let mut h: HANDLE = std::mem::zeroed();
            if OpenPrinterW(name.as_ptr(), &mut h, null()) == 0 {
                return Err(format!("Принтер «{printer}» не найден или недоступен (код {})", GetLastError()));
            }
            let doc = wide("FrontPOS Lite — чек");
            let dtype = wide("RAW");
            let info = DOC_INFO_1W { pDocName: doc.as_ptr() as *mut u16, pOutputFile: null_mut(), pDatatype: dtype.as_ptr() as *mut u16 };
            let res = (|| {
                if StartDocPrinterW(h, 1, &info as *const DOC_INFO_1W) == 0 {
                    return Err(format!("Принтер не принял задание (код {})", GetLastError()));
                }
                if StartPagePrinter(h) == 0 {
                    EndDocPrinter(h);
                    return Err(format!("Ошибка начала печати (код {})", GetLastError()));
                }
                let mut written = 0u32;
                let ok = WritePrinter(h, bytes.as_ptr() as *const _, bytes.len() as u32, &mut written);
                EndPagePrinter(h);
                EndDocPrinter(h);
                if ok == 0 || written as usize != bytes.len() {
                    return Err(format!("Ошибка передачи данных на принтер (код {})", GetLastError()));
                }
                Ok(())
            })();
            ClosePrinter(h);
            res
        }
    }
}

#[cfg(windows)]
pub use win::{list, raw};

#[cfg(test)]
mod tests {
    use std::io::Read;
    #[test]
    fn network_print() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let t = std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut v = vec![];
            s.read_to_end(&mut v).unwrap();
            v
        });
        super::net("127.0.0.1", port, &[0x1B, 0x40, 0x41]).unwrap();
        assert_eq!(t.join().unwrap(), vec![0x1B, 0x40, 0x41]);
        assert!(super::net("127.0.0.1", 1, b"x").is_err());
    }
}
