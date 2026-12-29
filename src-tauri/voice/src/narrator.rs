use crate::chat::{lines, mend, say};
use crate::engine::{Speaker, SAMPLE_RATE};
use crate::guess::Guesser;
use crate::language::Language;
use crate::pack::Pack;
use crate::source::unwrap_lines;
use crate::Result;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

const PAUSE_BETWEEN_LINES: usize = SAMPLE_RATE * 35 / 100;

const MOST_LOADED: usize = 2;
const LONGEST_EXTRACT: usize = 480;
const LONGEST_START: usize = 4_000;
const LETTERS_PER_SECOND: f32 = 16.0;

pub type Voices = HashMap<Language, String>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Line {
    pub text: String,
    pub language: Language,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Extract {
    pub lines: Vec<Line>,
    pub whole: bool,
}

pub struct Narrator {
    pack: Pack,
    speakers: Mutex<Vec<Arc<Speaker>>>,
    guesser: Mutex<Guesser>,
}

pub fn lines_of_text(text: &str) -> Vec<String> {
    lines(&unwrap_lines(text))
}

pub fn lines_of_pages(text: &str) -> Vec<String> {
    mend(text).lines().filter(|line| line.contains(char::is_alphanumeric)).map(String::from).collect()
}

fn opening(line: &str, room: usize) -> &str {
    let Some((limit, _)) = line.char_indices().nth(room) else { return line };
    let short = &line[..limit];
    let sentence = short.rmatch_indices(['.', '!', '?', '…']).map(|(at, end)| at + end.len());
    let end = sentence.into_iter().find(|&at| line[at..].starts_with(char::is_whitespace));
    short[..end.or_else(|| short.rfind(char::is_whitespace)).unwrap_or(limit)].trim_end()
}

pub fn start_of(texts: &[String]) -> Vec<String> {
    let mut start = Vec::new();
    let mut room = LONGEST_START;
    for text in texts {
        let part = opening(text, room);
        start.push(part.to_string());
        room = room.saturating_sub(part.chars().count());
        if room == 0 || part.len() < text.len() {
            break;
        }
    }
    start
}

pub fn extract(lines: &[Line]) -> Extract {
    let mut extract = Extract { lines: Vec::new(), whole: true };
    let mut room = LONGEST_EXTRACT;
    for Line { text, language } in lines {
        let part = if room == 0 { "" } else { opening(text, room) };
        if !part.is_empty() {
            extract.lines.push(Line { text: part.to_string(), language: *language });
        }
        if part.len() < text.len() {
            extract.whole = false;
            break;
        }
        room = room.saturating_sub(part.chars().count());
    }
    extract
}

pub fn likely_seconds(lines: &[String]) -> f32 {
    let letters: usize = lines.iter().map(|line| line.chars().count()).sum();
    let pauses = lines.len().saturating_sub(1) * PAUSE_BETWEEN_LINES;
    letters as f32 / LETTERS_PER_SECOND + pauses as f32 / SAMPLE_RATE as f32
}

impl Narrator {
    pub fn new(pack: Pack) -> Self {
        let guesser = Mutex::new(Guesser::new(&pack.languages(), Language::French));
        Self { pack, speakers: Mutex::default(), guesser }
    }

    pub fn lines(&self, texts: Vec<String>, wanted: Option<Language>, first: Language) -> Vec<Line> {
        let languages = match wanted {
            Some(language) => vec![language; texts.len()],
            None => {
                let mut guesser = self.guesser.lock().unwrap_or_else(PoisonError::into_inner);
                guesser.start(first);
                guesser.reply(&texts)
            }
        };
        texts.into_iter().zip(languages).map(|(text, language)| Line { text, language }).collect()
    }

    fn speaker(&self, language: Language) -> Result<Arc<Speaker>> {
        let mut speakers = self.speakers.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(speaker) = speakers.iter().find(|speaker| speaker.language() == language) {
            return Ok(speaker.clone());
        }
        speakers.truncate(MOST_LOADED - 1);
        let speaker = Arc::new(Speaker::load(&self.pack, language)?);
        speakers.insert(0, speaker.clone());
        Ok(speaker)
    }

    pub fn read(
        &self,
        lines: &[Line],
        voices: &Voices,
        listener: &mut (dyn FnMut(&[f32], f32) -> bool + Send),
    ) -> Result<()> {
        let all = lines.iter().map(|line| line.text.len()).sum::<usize>().max(1);
        let mut read = 0;
        let mut started = false;
        for Line { text, language } in lines {
            let share = read as f32 / all as f32;
            read += text.len();
            let said = say(text, *language);
            if said.is_empty() {
                continue;
            }
            if started && !listener(&[0.0; PAUSE_BETWEEN_LINES], share) {
                return Ok(());
            }
            started = true;
            let voice = voices.get(language).map_or(language.voices()[0], String::as_str);
            let mut goes_on = true;
            self.speaker(*language)?.speak(voice, &said, &mut |audio| {
                goes_on = listener(audio, share);
                goes_on
            })?;
            if !goes_on {
                return Ok(());
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_keeps_its_numbers_and_a_text_loses_its_markup() {
        assert_eq!(lines_of_text("# Titre\n\n- un\n---\nCeci **est**\nla fin."), ["Titre", "un", "Ceci est la fin."]);
        assert_eq!(lines_of_pages("Chapitre 2\n***\nLe texte."), ["Chapitre 2", "Le texte."]);
    }

    fn line(text: &str, language: Language) -> Line {
        Line { text: text.into(), language }
    }

    #[test]
    fn a_short_text_is_its_own_extract() {
        let lines = [line("Bonjour.", Language::French), line("Hello.", Language::English)];
        assert_eq!(extract(&lines), Extract { lines: lines.to_vec(), whole: true });
        assert_eq!(extract(&[]), Extract { lines: Vec::new(), whole: true });
    }

    #[test]
    fn a_long_text_gives_its_first_sentences() {
        let sentence = "Une phrase déjà assez longue pour un essai. ";
        let found = extract(&[line("Titre", Language::French), line(sentence.repeat(20).trim(), Language::French)]);
        assert!(!found.whole);
        assert_eq!(found.lines[1].text, sentence.repeat(10).trim());
        let seconds = likely_seconds(&found.lines.into_iter().map(|line| line.text).collect::<Vec<_>>());
        assert!((20.0..35.0).contains(&seconds), "{seconds}");
        assert_eq!(opening("sans aucun point", 12), "sans aucun");
        assert_eq!(opening("3.14 et la suite", 9), "3.14 et");
        assert_eq!(opening("éééééé", 3), "ééé");
    }

    #[test]
    fn a_huge_text_is_guessed_from_its_start_only() {
        let long = "Le vieux port se réveille. ".repeat(100_000);
        assert!(start_of(std::slice::from_ref(&long))[0].chars().count() <= LONGEST_START);
        let lines = vec!["Le vieux port se réveille.".to_string(); 100_000];
        assert!(start_of(&lines).len() < 200);
        assert_eq!(start_of(&["Un.".into(), "Deux.".into()]), ["Un.", "Deux."]);
    }

    #[test]
    fn no_text_can_stop_the_reading() {
        const PARTS: [&str; 44] = [
            "a",
            "é",
            "e\u{301}",
            "I",
            "XIV",
            "St",
            "0",
            "12",
            "1,5",
            "3.14",
            "%",
            "€",
            "$",
            "°C",
            "km/h",
            "h",
            ":",
            "-",
            "–",
            "/",
            ".",
            "...",
            "…",
            ",",
            "'",
            "’",
            "«",
            "*",
            "#",
            "_",
            "`",
            "[",
            "](",
            ")",
            "|",
            " ",
            "\u{a0}",
            "\n",
            "\t",
            "\u{200b}",
            "🎉",
            "你",
            "ß",
            "99999999999999999999999",
        ];
        let mut seed = 7_u64;
        for _ in 0..150 {
            let text: String = (0..24)
                .map(|_| {
                    seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
                    PARTS[(seed >> 33) as usize % PARTS.len()]
                })
                .collect();
            for line in lines_of_text(&text).iter().chain(&lines_of_pages(&text)) {
                for language in Language::ALL {
                    say(line, language);
                }
            }
        }
    }
}
