use std::io::{BufWriter, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const LONGEST_NAME: usize = 60;

pub struct Encoder {
    program: Child,
    input: Option<BufWriter<ChildStdin>>,
    unfinished: PathBuf,
    output: PathBuf,
}

impl Encoder {
    pub fn start(output: PathBuf, speed: f32, rate: usize) -> Result<Self, String> {
        let unfinished = output.with_extension("mp3.part");
        let mut program = Command::new("ffmpeg")
            .args(["-hide_banner", "-loglevel", "error", "-y", "-f", "s16le", "-ar", &rate.to_string(), "-ac", "1"])
            .args(["-i", "pipe:0", "-filter:a", &format!("atempo={speed:.2}"), "-q:a", "2", "-f", "mp3"])
            .arg(&unfinished)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|_| "no-ffmpeg")?;
        let input = program.stdin.take().map(BufWriter::new);
        Ok(Self { program, input, unfinished, output })
    }

    pub fn write(&mut self, samples: &[f32]) -> bool {
        let Some(input) = &mut self.input else { return false };
        samples
            .iter()
            .all(|sample| input.write_all(&((sample.clamp(-1.0, 1.0) * 32_767.0) as i16).to_le_bytes()).is_ok())
    }

    pub fn finish(mut self) -> Result<PathBuf, String> {
        let sent = self.input.take().is_some_and(|mut input| input.flush().is_ok());
        let encoded = self.program.wait().is_ok_and(|status| status.success());
        if !sent || !encoded || std::fs::rename(&self.unfinished, &self.output).is_err() {
            return Err("cannot-write".into());
        }
        Ok(self.output.clone())
    }
}

impl Drop for Encoder {
    fn drop(&mut self) {
        drop(self.input.take());
        let _ = self.program.wait();
        let _ = std::fs::remove_file(&self.unfinished);
    }
}

pub fn name_from(text: &str) -> String {
    let words = text
        .split_whitespace()
        .map(|word| word.chars().filter(|c| c.is_alphanumeric() || "-'’".contains(*c)).collect::<String>())
        .filter(|word| word.contains(char::is_alphanumeric));
    let name = words.take(6).collect::<Vec<_>>().join(" ");
    let short = name.chars().take(LONGEST_NAME).collect::<String>().trim().to_string();
    if short.is_empty() {
        "EzVoice".into()
    } else {
        short
    }
}

pub fn free_place(folder: &Path, name: &str) -> PathBuf {
    let first = folder.join(format!("{name}.mp3"));
    std::iter::once(first.clone())
        .chain((2..).map(|number| folder.join(format!("{name} ({number}).mp3"))))
        .find(|place| !place.exists())
        .unwrap_or(first)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_file_after_the_first_words() {
        assert_eq!(name_from("# Salut, ça va ? L'ami <de> C:\\x et"), "Salut ça va L'ami de Cx");
        assert_eq!(name_from("..."), "EzVoice");
    }

    #[test]
    fn never_replaces_a_file() {
        let folder = std::env::temp_dir().join(format!("ezvoice-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        assert_eq!(free_place(&folder, "a.b"), folder.join("a.b.mp3"));
        std::fs::write(folder.join("a.b.mp3"), "").unwrap();
        assert_eq!(free_place(&folder, "a.b"), folder.join("a.b (2).mp3"));
        std::fs::remove_dir_all(folder).unwrap();
    }
}
