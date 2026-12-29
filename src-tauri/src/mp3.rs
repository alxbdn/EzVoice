use crate::stretch::Stretch;
use mp3lame_encoder::{max_required_buffer_size, Builder, FlushNoGap, Mode, MonoPcm, Quality, VbrMode};
use std::fs::File;
use std::io::{BufWriter, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

const LONGEST_NAME: usize = 60;
const FLUSH_ROOM: usize = 7_200;

pub struct Encoder {
    lame: mp3lame_encoder::Encoder,
    stretch: Stretch,
    file: Option<BufWriter<File>>,
    unfinished: PathBuf,
    output: PathBuf,
}

fn lame(rate: usize) -> Option<mp3lame_encoder::Encoder> {
    Builder::new()?
        .with_num_channels(1)
        .and_then(|builder| builder.with_sample_rate(rate as u32))
        .and_then(|builder| builder.with_mode(Mode::Mono))
        .and_then(|builder| builder.with_quality(Quality::Good))
        .and_then(|builder| builder.with_vbr_mode(VbrMode::Mtrh))
        .and_then(|builder| builder.with_vbr_quality(Quality::NearBest))
        .and_then(|builder| builder.with_to_write_vbr_tag(true))
        .and_then(Builder::build)
        .ok()
}

impl Encoder {
    pub fn start(output: PathBuf, speed: f32, rate: usize) -> Result<Self, String> {
        let unfinished = output.with_extension("mp3.part");
        let lame = lame(rate).ok_or("cannot-write")?;
        let file = File::create(&unfinished).map_err(|_| "cannot-write")?;
        Ok(Self { lame, stretch: Stretch::new(speed), file: Some(BufWriter::new(file)), unfinished, output })
    }

    pub fn write(&mut self, samples: &[f32]) -> bool {
        let samples = self.stretch.push(samples);
        self.encode(&samples)
    }

    fn encode(&mut self, samples: &[f32]) -> bool {
        if samples.is_empty() {
            return true;
        }
        let samples: Vec<i16> = samples.iter().map(|sample| (sample.clamp(-1.0, 1.0) * 32_767.0) as i16).collect();
        let mut encoded = Vec::with_capacity(max_required_buffer_size(samples.len()));
        self.lame.encode_to_vec(MonoPcm(&samples), &mut encoded).is_ok() && self.save(&encoded)
    }

    fn save(&mut self, encoded: &[u8]) -> bool {
        self.file.as_mut().is_some_and(|file| file.write_all(encoded).is_ok())
    }

    fn write_the_end(&mut self) -> bool {
        let rest = self.stretch.finish();
        let mut last = Vec::with_capacity(FLUSH_ROOM);
        if !self.encode(&rest) || self.lame.flush_to_vec::<FlushNoGap>(&mut last).is_err() || !self.save(&last) {
            return false;
        }
        let mut header = Vec::with_capacity(self.lame.lame_tag_size());
        let has_header = self.lame.lame_tag_encode_to_vec(&mut header).is_some();
        self.file.take().is_some_and(|mut file| {
            let written = !has_header || file.seek(SeekFrom::Start(0)).is_ok() && file.write_all(&header).is_ok();
            written && file.flush().is_ok()
        })
    }

    pub fn finish(mut self) -> Result<PathBuf, String> {
        if !self.write_the_end() || std::fs::rename(&self.unfinished, &self.output).is_err() {
            return Err("cannot-write".into());
        }
        Ok(self.output.clone())
    }
}

impl Drop for Encoder {
    fn drop(&mut self) {
        drop(self.file.take());
        let _ = std::fs::remove_file(&self.unfinished);
    }
}

const LONGEST_CHOSEN_NAME: usize = 120;
const DEVICES: [&str; 6] = ["CON", "PRN", "AUX", "NUL", "COM", "LPT"];

fn is_device(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or(name).trim_end().to_uppercase();
    DEVICES.contains(&stem.trim_end_matches(|c: char| c.is_ascii_digit() || "¹²³".contains(c)))
}

fn allowed(name: String) -> String {
    if is_device(&name) {
        return format!("_{name}");
    }
    name
}

pub fn chosen_name(wanted: &str) -> Option<String> {
    let wanted = wanted.trim();
    let end = wanted.len().saturating_sub(4);
    let stem = if wanted.is_char_boundary(end) && wanted[end..].eq_ignore_ascii_case(".mp3") {
        &wanted[..end]
    } else {
        wanted
    };
    let clean: String =
        stem.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { ' ' } else { c }).collect();
    let short: String =
        clean.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(LONGEST_CHOSEN_NAME).collect();
    let name = short.trim_end_matches(['.', ' ']);
    name.contains(char::is_alphanumeric).then(|| allowed(name.to_string()))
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
        allowed(short)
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
    fn a_chosen_name_stays_a_plain_file_name() {
        let chosen = |name| chosen_name(name).unwrap();
        assert_eq!(chosen(" Chapitre 1 : le départ.mp3 "), "Chapitre 1 le départ");
        assert_eq!(chosen("..\\..\\Windows/a?*"), ".. .. Windows a");
        assert_eq!(chosen("a.b..."), "a.b");
        assert_eq!(chosen("été"), "été");
        for device in ["nul", "CON.txt", "com1", "LPT¹"] {
            assert!(chosen(device).starts_with('_'), "{device}");
        }
        assert_eq!(chosen("Console"), "Console");
        assert_eq!(chosen(&"é".repeat(500)).chars().count(), LONGEST_CHOSEN_NAME);
        assert_eq!((chosen_name("  "), chosen_name("..."), chosen_name(".mp3")), (None, None, None));
        assert_eq!(name_from("NUL"), "_NUL");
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

    #[test]
    fn writes_a_whole_mp3() {
        let folder = std::env::temp_dir().join(format!("ezvoice-mp3-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let place = folder.join("tone.mp3");
        let mut encoder = Encoder::start(place.clone(), 2.0, 24_000).unwrap();
        let sound: Vec<f32> = (0..96_000).map(|i| (i as f32 * 0.05).sin() * 0.5).collect();
        assert!(sound.chunks(1_920).all(|chunk| encoder.write(chunk)));
        assert_eq!(encoder.finish().unwrap(), place);
        let written = std::fs::read(&place).unwrap();
        assert_eq!((written[0], written[1] & 0xE0), (0xFF, 0xE0));
        assert!(written.windows(4).any(|mark| mark == b"Xing"), "no length header");
        assert!(!folder.join("tone.mp3.part").exists());
        std::fs::copy(&place, std::env::temp_dir().join("ezvoice-last-tone.mp3")).unwrap();
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_stopped_mp3_leaves_nothing() {
        let folder = std::env::temp_dir().join(format!("ezvoice-stop-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let mut encoder = Encoder::start(folder.join("a.mp3"), 1.0, 24_000).unwrap();
        assert!(encoder.write(&[0.1; 5_000]));
        drop(encoder);
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 0);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
