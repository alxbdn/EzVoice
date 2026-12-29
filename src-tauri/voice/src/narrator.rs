use crate::chat::{lines, mend, say};
use crate::engine::{Speaker, SAMPLE_RATE};
use crate::guess::Guesser;
use crate::language::Language;
use crate::pack::Pack;
use crate::source::unwrap_lines;
use crate::Result;
use std::collections::HashMap;

const PAUSE_BETWEEN_LINES: usize = SAMPLE_RATE * 35 / 100;

const MOST_LOADED: usize = 2;

pub type Voices = HashMap<Language, String>;

pub struct Narrator {
    pack: Pack,
    speakers: Vec<(Language, Speaker)>,
    guesser: Guesser,
}

pub fn lines_of_text(text: &str) -> Vec<String> {
    lines(&unwrap_lines(text))
}

pub fn lines_of_pages(text: &str) -> Vec<String> {
    mend(text).lines().filter(|line| line.contains(char::is_alphanumeric)).map(String::from).collect()
}

impl Narrator {
    pub fn new(pack: Pack) -> Self {
        let guesser = Guesser::new(&pack.languages(), Language::French);
        Self { pack, speakers: Vec::new(), guesser }
    }

    fn languages_of(&mut self, lines: &[String], wanted: Option<Language>, first: Language) -> Vec<Language> {
        match wanted {
            Some(language) => vec![language; lines.len()],
            None => {
                self.guesser.start(first);
                self.guesser.reply(lines)
            }
        }
    }

    fn speaker(&mut self, language: Language) -> Result<&Speaker> {
        let at = match self.speakers.iter().position(|(known, _)| *known == language) {
            Some(at) => at,
            None => {
                self.speakers.truncate(MOST_LOADED - 1);
                self.speakers.insert(0, (language, Speaker::load(&self.pack, language)?));
                0
            }
        };
        Ok(&self.speakers[at].1)
    }

    pub fn read(
        &mut self,
        lines: &[String],
        wanted: Option<Language>,
        first: Language,
        voices: &Voices,
        listener: &mut (dyn FnMut(&[f32], f32) -> bool + Send),
    ) -> Result<()> {
        let languages = self.languages_of(lines, wanted, first);
        let all = lines.iter().map(String::len).sum::<usize>().max(1);
        let mut read = 0;
        let mut started = false;
        for (line, language) in lines.iter().zip(languages) {
            let share = read as f32 / all as f32;
            read += line.len();
            let said = say(line, language);
            if said.is_empty() {
                continue;
            }
            if started && !listener(&[0.0; PAUSE_BETWEEN_LINES], share) {
                return Ok(());
            }
            started = true;
            let voice = voices.get(&language).map_or(language.voices()[0], String::as_str);
            let mut goes_on = true;
            self.speaker(language)?.speak(voice, &said, &mut |audio| {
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
}
