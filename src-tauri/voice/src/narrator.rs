use crate::chat::{lines, mend, say};
use crate::engine::{Speaker, SAMPLE_RATE};
use crate::guess::Guesser;
use crate::language::Language;
use crate::pack::Pack;
use crate::source::unwrap_lines;
use crate::Result;

const PAUSE_BETWEEN_LINES: usize = SAMPLE_RATE * 35 / 100;

pub struct Voices {
    pub french: String,
    pub english: String,
}

pub struct Narrator {
    pack: Pack,
    english: Option<Speaker>,
    french: Option<Speaker>,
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
        Self { pack, english: None, french: None, guesser: Guesser::new(Language::French) }
    }

    pub fn read(
        &mut self,
        lines: &[String],
        voices: &Voices,
        listener: &mut (dyn FnMut(&[f32], f32) -> bool + Send),
    ) -> Result<()> {
        self.guesser.start(Language::French);
        let languages = self.guesser.reply(lines);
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
            let (speaker, voice) = match language {
                Language::French => (&mut self.french, &voices.french),
                Language::English => (&mut self.english, &voices.english),
            };
            let speaker = match speaker {
                Some(speaker) => speaker,
                None => speaker.insert(Speaker::load(&self.pack, language)?),
            };
            let mut goes_on = true;
            speaker.speak(voice, &said, &mut |audio| {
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
