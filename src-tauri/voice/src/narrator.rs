use crate::chat::{lines, mend, say};
use crate::engine::{Speaker, SAMPLE_RATE};
use crate::guess::Guesser;
use crate::language::Language;
use crate::pack::Pack;
use crate::source::unwrap_lines;
use crate::Result;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

const PAUSE_BETWEEN_LINES: usize = SAMPLE_RATE * 35 / 100;

const MOST_LOADED: usize = 2;
const LONGEST_EXTRACT: usize = 300;

pub type Voices = HashMap<Language, String>;

#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub text: String,
    pub language: Language,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Extract {
    pub language: Language,
    pub lines: Vec<String>,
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

fn extract(lines: &[Line], language: Language) -> Extract {
    let mut extract = Extract { language, lines: Vec::new(), whole: true };
    let mut room = LONGEST_EXTRACT;
    for line in lines.iter().filter(|line| line.language == language) {
        let part = if room == 0 { "" } else { opening(&line.text, room) };
        if !part.is_empty() {
            extract.lines.push(part.to_string());
        }
        if part.len() < line.text.len() {
            extract.whole = false;
            break;
        }
        room = room.saturating_sub(part.chars().count());
    }
    extract
}

pub fn extracts(lines: &[Line]) -> Vec<Extract> {
    let mut lengths: Vec<(Language, usize)> = Vec::new();
    for line in lines {
        match lengths.iter_mut().find(|(language, _)| *language == line.language) {
            Some((_, length)) => *length += line.text.len(),
            None => lengths.push((line.language, line.text.len())),
        }
    }
    lengths.sort_by_key(|&(_, length)| std::cmp::Reverse(length));
    lengths.into_iter().map(|(language, _)| extract(lines, language)).collect()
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
        let lines = [line("Bonjour.", Language::French), line("Ça va ?", Language::French)];
        let whole =
            Extract { language: Language::French, lines: vec!["Bonjour.".into(), "Ça va ?".into()], whole: true };
        assert_eq!(extracts(&lines), [whole]);
        assert!(extracts(&[]).is_empty());
    }

    #[test]
    fn a_long_text_gives_its_first_sentences() {
        let sentence = "Une phrase déjà assez longue pour un essai. ";
        let found = extracts(&[line("Titre", Language::French), line(sentence.repeat(20).trim(), Language::French)]);
        assert!(!found[0].whole);
        assert_eq!(found[0].lines, ["Titre", sentence.repeat(6).trim()]);
        assert_eq!(opening("sans aucun point", 12), "sans aucun");
        assert_eq!(opening("3.14 et la suite", 9), "3.14 et");
        assert_eq!(opening("éééééé", 3), "ééé");
    }

    #[test]
    fn each_language_has_an_extract_and_the_longest_part_comes_first() {
        let lines = [
            line("Hello.", Language::English),
            line("Voici un texte plus long.", Language::French),
            line("Bye.", Language::English),
        ];
        let found = extracts(&lines);
        assert_eq!(
            found.iter().map(|extract| extract.language).collect::<Vec<_>>(),
            [Language::French, Language::English]
        );
        assert_eq!(found[1].lines, ["Hello.", "Bye."]);
    }
}
