use ezvoice_engine::language::Language;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{File, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

const LIST: &str = include_str!("../downloads.json");
const PROTOCOLS: &str = if cfg!(debug_assertions) { "=http,https" } else { "=https" };
const MOST_FAILURES: usize = 3;
const PAUSE: Duration = Duration::from_secs(1);
const PIECE: usize = 256 * 1024;
const NO_WINDOW: u32 = 0x0800_0000;
const CANNOT_RESUME: i32 = 33;

type Outcome<T> = Result<T, String>;

#[derive(Deserialize)]
struct List {
    from: String,
    items: Vec<Item>,
}

#[derive(Deserialize)]
struct Item {
    id: String,
    files: Vec<Wanted>,
}

#[derive(Deserialize)]
struct Wanted {
    path: String,
    size: u64,
    sha256: String,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Offer {
    id: String,
    size: u64,
    ready: bool,
}

pub struct Models {
    list: List,
    added: PathBuf,
    shipped: PathBuf,
}

enum Received {
    All,
    Part { new: u64, code: Option<i32> },
}

#[derive(Default)]
pub struct Downloads {
    turn: Mutex<()>,
    running: Mutex<Option<Child>>,
    stopped: AtomicU64,
}

fn locked<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(PoisonError::into_inner)
}

fn curl() -> PathBuf {
    let windows = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    Path::new(&windows).join("System32").join("curl.exe")
}

fn size_of(path: &Path) -> u64 {
    path.metadata().map_or(0, |about| about.len())
}

fn cannot_save(error: std::io::Error) -> String {
    if error.kind() == ErrorKind::StorageFull { "no-space" } else { "cannot-save" }.into()
}

fn sha256(path: &Path) -> std::io::Result<String> {
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut piece = vec![0; PIECE];
    loop {
        match file.read(&mut piece)? {
            0 => break,
            count => hash.update(&piece[..count]),
        }
    }
    Ok(hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
}

impl Item {
    fn is_in(&self, folder: &Path) -> bool {
        self.files.iter().all(|file| folder.join(&file.path).is_file())
    }

    fn size(&self) -> u64 {
        self.files.iter().map(|file| file.size).sum()
    }
}

impl Models {
    pub fn new(list: Option<&str>, added: PathBuf, shipped: PathBuf) -> Outcome<Self> {
        let list = serde_json::from_str(list.unwrap_or(LIST)).map_err(|error| error.to_string())?;
        Ok(Self { list, added, shipped })
    }

    pub fn voices(&self) -> Vec<PathBuf> {
        vec![self.added.join("voices"), self.shipped.join("voices")]
    }

    pub fn folder(&self, name: &str, is_ready: impl Fn(&Path) -> bool) -> PathBuf {
        let added = self.added.join(name);
        if is_ready(&added) {
            added
        } else {
            self.shipped.join(name)
        }
    }

    pub fn offers(&self) -> Vec<Offer> {
        let ready = |item: &Item| item.is_in(&self.added) || item.is_in(&self.shipped);
        let offer = |item: &Item| Offer { id: item.id.clone(), size: item.size(), ready: ready(item) };
        self.list.items.iter().map(offer).collect()
    }
}

impl Downloads {
    pub fn stop(&self, id: u64) {
        self.stopped.fetch_max(id, Ordering::Relaxed);
        if let Some(child) = &mut *locked(&self.running) {
            let _ = child.kill();
        }
    }

    fn is_wanted(&self, id: u64) -> bool {
        self.stopped.load(Ordering::Relaxed) < id
    }

    pub fn run(&self, id: u64, models: &Models, name: &str, tell: &dyn Fn(f32)) -> Outcome<()> {
        let item = models.list.items.iter().find(|item| item.id == name).ok_or("unknown-download")?;
        let _turn = locked(&self.turn);
        let (mut before, all) = (0, item.size());
        for file in &item.files {
            let target = models.added.join(&file.path);
            if !target.is_file() {
                let url = format!("{}/{}", models.list.from, file.path.replace('/', "-"));
                self.fetch(id, &url, file, &target, &|size| tell((before + size) as f32 / all as f32))?;
            }
            before += file.size;
            tell(before as f32 / all as f32);
        }
        Ok(())
    }

    fn fetch(&self, id: u64, url: &str, file: &Wanted, target: &Path, tell: &dyn Fn(u64)) -> Outcome<()> {
        let mut partial = target.as_os_str().to_owned();
        partial.push(".part");
        let partial = PathBuf::from(partial);
        std::fs::create_dir_all(target.parent().unwrap_or(target)).map_err(cannot_save)?;
        let mut failures = 0;
        while size_of(&partial) < file.size {
            let received = self.receive(id, url, &partial, file.size, tell)?;
            if !self.is_wanted(id) {
                return Err("stopped".into());
            }
            let Received::Part { new, code } = received else { break };
            if code == Some(CANNOT_RESUME) {
                std::fs::remove_file(&partial).map_err(cannot_save)?;
            }
            failures = if new > 0 { 1 } else { failures + 1 };
            if failures == MOST_FAILURES {
                return Err("no-connection".into());
            }
            std::thread::sleep(PAUSE);
        }
        if sha256(&partial).map_err(cannot_save)? != file.sha256 {
            std::fs::remove_file(&partial).map_err(cannot_save)?;
            return Err("bad-download".into());
        }
        std::fs::rename(&partial, target).map_err(cannot_save)
    }

    fn receive(&self, id: u64, url: &str, partial: &Path, size: u64, tell: &dyn Fn(u64)) -> Outcome<Received> {
        let start = size_of(partial);
        let mut output = OpenOptions::new().create(true).append(true).open(partial).map_err(cannot_save)?;
        let mut child = Command::new(curl())
            .args(["-q", "--fail", "--silent", "--location", "--proto", PROTOCOLS, "--proto-redir", PROTOCOLS])
            .args(["--connect-timeout", "15", "--speed-limit", "1", "--speed-time", "30"])
            .args(["--continue-at", &start.to_string(), "--url", url])
            .creation_flags(NO_WINDOW)
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|_| "no-connection")?;
        let mut content = child.stdout.take().ok_or("no-connection")?;
        *locked(&self.running) = Some(child);
        if !self.is_wanted(id) {
            self.stop(id);
        }
        let mut have = start;
        let mut piece = vec![0; PIECE];
        let saved = loop {
            match content.read(&mut piece) {
                Ok(0) | Err(_) => break Ok(()),
                Ok(count) => {
                    if let Err(error) = output.write_all(&piece[..count]) {
                        break Err(cannot_save(error));
                    }
                    have += count as u64;
                    tell(have.min(size));
                    if have > size {
                        break Ok(());
                    }
                }
            }
        };
        drop(content);
        let ended = locked(&self.running).take().and_then(|mut child| child.wait().ok());
        saved?;
        if have >= size {
            return Ok(Received::All);
        }
        Ok(Received::Part { new: have - start, code: ended.and_then(|status| status.code()) })
    }
}

pub fn is_language(name: &str) -> bool {
    Language::from_code(name).is_some()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;
    use std::sync::Arc;

    fn served(content: &'static [u8], cut_first_at: usize) -> (String, Arc<Mutex<Vec<usize>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let from = format!("http://{}", listener.local_addr().unwrap());
        let starts = Arc::new(Mutex::new(Vec::new()));
        let asked = starts.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let lines = BufReader::new(stream.try_clone().unwrap()).lines().map_while(Result::ok);
                let head: Vec<String> = lines.take_while(|line| !line.is_empty()).collect();
                let range = head.iter().find_map(|line| {
                    line.to_lowercase().strip_prefix("range: bytes=")?.strip_suffix('-')?.parse().ok()
                });
                let start: usize = range.unwrap_or(0);
                let end = if asked.lock().unwrap().is_empty() { cut_first_at } else { content.len() };
                asked.lock().unwrap().push(start);
                let status = if start > 0 { "206 Partial Content" } else { "200 OK" };
                let (length, last, all) = (content.len() - start, content.len() - 1, content.len());
                let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Length: {length}\r\nContent-Range: bytes {start}-{last}/{all}\r\nConnection: close\r\n\r\n");
                let _ = stream.write_all(&content[start.min(end)..end]);
            }
        });
        (from, starts)
    }

    fn models(name: &str, from: &str, size: usize, sha256: &str) -> Models {
        let folder = std::env::temp_dir().join(format!("ezvoice-download-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        let list = format!(
            r#"{{"from":"{from}","items":[{{"id":"fr","files":[{{"path":"voices/fr/weights","size":{size},"sha256":"{sha256}"}}]}}]}}"#
        );
        Models::new(Some(&list), folder.join("added"), folder.join("shipped")).unwrap()
    }

    fn cleaned(models: &Models) {
        std::fs::remove_dir_all(models.added.parent().unwrap()).unwrap();
    }

    const HELLO: &[u8] = b"hello";
    const HELLO_SHA256: &str = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";

    #[test]
    fn a_download_that_is_cut_goes_on_where_it_stopped() {
        let (from, starts) = served(HELLO, 2);
        let models = models("cut", &from, HELLO.len(), HELLO_SHA256);
        assert!(!models.offers()[0].ready);
        let shares = RefCell::new(Vec::new());
        Downloads::default().run(1, &models, "fr", &|share| shares.borrow_mut().push(share)).unwrap();
        assert_eq!(std::fs::read(models.added.join("voices/fr/weights")).unwrap(), HELLO);
        assert_eq!(*starts.lock().unwrap(), [0, 2]);
        assert_eq!(shares.borrow().last(), Some(&1.0));
        assert_eq!(models.offers(), [Offer { id: "fr".into(), size: 5, ready: true }]);
        cleaned(&models);
    }

    #[test]
    fn a_file_with_other_content_is_refused_and_leaves_nothing() {
        for (name, size) in [("other", 5), ("longer", 3)] {
            let (from, _) = served(b"hellO", 5);
            let models = models(name, &from, size, HELLO_SHA256);
            assert_eq!(Downloads::default().run(1, &models, "fr", &|_| {}).unwrap_err(), "bad-download");
            assert_eq!(std::fs::read_dir(models.added.join("voices/fr")).unwrap().count(), 0);
            cleaned(&models);
        }
    }

    #[test]
    fn a_stopped_download_ends_and_an_unknown_one_never_starts() {
        let (from, starts) = served(HELLO, 5);
        let models = models("stopped", &from, HELLO.len(), HELLO_SHA256);
        let downloads = Downloads::default();
        assert_eq!(downloads.run(1, &models, "../fr", &|_| {}).unwrap_err(), "unknown-download");
        assert!(starts.lock().unwrap().is_empty());
        downloads.stop(1);
        assert_eq!(downloads.run(1, &models, "fr", &|_| {}).unwrap_err(), "stopped");
        downloads.run(2, &models, "fr", &|_| {}).unwrap();
        cleaned(&models);
    }

    #[test]
    fn no_connection_is_said() {
        let models = models("offline", "http://127.0.0.1:9", 5, HELLO_SHA256);
        assert_eq!(Downloads::default().run(1, &models, "fr", &|_| {}).unwrap_err(), "no-connection");
        cleaned(&models);
    }

    #[test]
    fn the_list_has_every_file_of_every_model() {
        let models = Models::new(None, "added".into(), "shipped".into()).unwrap();
        assert!(models.list.from.starts_with("https://github.com/alxbdn/EzVoice/releases/download/"));
        let mut listed: Vec<_> =
            models.list.items.iter().flat_map(|item| &item.files).map(|file| file.path.clone()).collect();
        let voices =
            Language::ALL.into_iter().flat_map(ezvoice_engine::pack::files).map(|path| format!("voices/{path}"));
        let dictation = ezvoice_engine::transcriber::FILES.map(|name| format!("dictation/{name}"));
        let translation = ezvoice_engine::translation::translator::FILES.map(|name| format!("translation/{name}"));
        let mut wanted: Vec<_> = voices.chain(dictation).chain(translation).collect();
        listed.sort();
        wanted.sort();
        assert_eq!(listed, wanted);
        assert!(models
            .list
            .items
            .iter()
            .flat_map(|item| &item.files)
            .all(|file| file.sha256.len() == 64 && file.size > 0));
    }
}
