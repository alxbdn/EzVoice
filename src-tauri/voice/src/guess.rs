use crate::chat::words_that_tell_the_language;
use crate::language::Language;
use lingua::{LanguageDetector, LanguageDetectorBuilder};

const SURE: f64 = 0.65;
const SURE_FROM_TWO_WORDS: f64 = 0.9;
const SURE_ENOUGH_TO_SWITCH: f64 = 0.9;
const WORDS_TO_SWITCH: usize = 4;
const TOLD_BY_A_WORD: f64 = 0.95;
const FRENCH_WORDS: &[&str] = &[
    "le", "la", "les", "un", "une", "des", "du", "de", "et", "est", "sont", "je", "tu", "il", "elle", "nous", "vous",
    "ils", "elles", "ce", "cette", "ces", "dans", "pour", "pas", "que", "qui", "mais", "avec", "sur", "oui", "non",
    "bonjour", "bonsoir", "salut", "merci", "tout", "tous", "aussi", "comme", "bien", "bonne", "bon", "voici", "voilà",
    "super", "parfait", "sans", "ou", "au", "aux", "mon", "ton", "son", "ma", "ta", "sa", "tes", "mes", "ses", "si",
    "puis", "ensuite", "enfin", "alors", "donc", "ici", "souci", "autre", "autres", "quoi", "comment", "pourquoi",
];
const ENGLISH_WORDS: &[&str] = &[
    "the", "and", "is", "are", "you", "that", "this", "these", "those", "for", "with", "have", "has", "from", "not",
    "but", "what", "can", "your", "will", "here", "there", "hello", "hi", "thanks", "thank", "yes", "all", "very",
    "also", "like", "just", "of", "to", "in", "it", "it's", "i", "i'm", "me", "my", "we", "they", "do", "don't", "let",
    "let's", "how", "why", "when", "where", "sure", "great", "good", "okay", "right", "then", "next", "if", "or", "at",
    "by", "be", "was", "an", "sounds",
];
const FRENCH_ELISIONS: &[&str] = &["l'", "d'", "c'", "qu'", "j'", "n'", "s'", "m'", "t'"];
const FRENCH_LETTERS: &str = "éèêëàâùûîïôçœ";

pub struct Guesser {
    detector: LanguageDetector,
    last: Language,
}

impl Guesser {
    pub fn new(first: Language) -> Self {
        let known = [lingua::Language::English, lingua::Language::French];
        Self {
            detector: LanguageDetectorBuilder::from_languages(&known).with_preloaded_language_models().build(),
            last: first,
        }
    }

    pub fn start(&mut self, first: Language) {
        self.last = first;
    }

    pub fn reply(&mut self, lines: &[String]) -> Vec<Language> {
        let whole = lines.join(" ");
        let needed = if whole.split_whitespace().count() <= 2 { SURE_FROM_TWO_WORDS } else { SURE };
        if let Some((language, _)) = self.best(&whole).filter(|&(_, share)| share >= needed) {
            self.last = language;
        }
        lines.iter().map(|line| self.line(line)).collect()
    }

    fn line(&self, line: &str) -> Language {
        let long = line.split_whitespace().count() >= WORDS_TO_SWITCH;
        match self.best(line) {
            Some((language, share)) if long && share >= SURE_ENOUGH_TO_SWITCH => language,
            _ => self.last,
        }
    }

    fn best(&self, text: &str) -> Option<(Language, f64)> {
        let words = words_that_tell_the_language(text);
        if !words.chars().any(char::is_alphabetic) {
            return None;
        }
        if let Some(language) = told_by_words(&words) {
            return Some((language, TOLD_BY_A_WORD));
        }
        let french = self.detector.compute_language_confidence(words, lingua::Language::French);
        Some(if french >= 0.5 { (Language::French, french) } else { (Language::English, 1.0 - french) })
    }
}

fn told_by_words(text: &str) -> Option<Language> {
    let text = text.to_lowercase().replace('’', "'");
    let (mut french, mut english) = (0, 0);
    for word in text.split(|c: char| !c.is_alphabetic() && c != '\'').filter(|word| !word.is_empty()) {
        let elided = FRENCH_ELISIONS.iter().any(|start| word.starts_with(start));
        french += usize::from(elided || FRENCH_WORDS.contains(&word) || word.contains(|c| FRENCH_LETTERS.contains(c)));
        english += usize::from(ENGLISH_WORDS.contains(&word));
    }
    match french.cmp(&english) {
        std::cmp::Ordering::Greater => Some(Language::French),
        std::cmp::Ordering::Less => Some(Language::English),
        std::cmp::Ordering::Equal => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Language::{English, French};

    fn guess(guesser: &mut Guesser, text: &str) -> Language {
        guesser.reply(&[text.to_string()])[0]
    }

    #[test]
    fn short_sentences_keep_their_language() {
        let french = [
            "Parfait !",
            "Voici quelques exemples :",
            "Exactement.",
            "Vraiment ?",
            "Bonne question !",
            "D'accord.",
            "Attention aux fichiers temporaires.",
            "Super !",
            "Bien joué.",
            "Pas de souci.",
            "Ça marche.",
            "Et voilà !",
            "Autres options :",
            "En résumé :",
            "À retenir :",
            "Lance Docker dans WSL2, puis ouvre le port 3000.",
            "Redémarre le serveur.",
            "Clique sur Save.",
            "Franchement, oui.",
            "Aucun problème.",
            "Le login est OK.",
            "Essaie avec `docker restart`.",
        ];
        let english = [
            "Sure!",
            "Here are 3 examples:",
            "Great question!",
            "Let me know.",
            "Your RTX 4090 has 24 GB of VRAM.",
            "Sounds good.",
            "Thanks!",
            "In short:",
            "Next steps:",
            "Of course.",
            "Absolutely!",
            "Everything works now.",
            "Good luck!",
            "Nothing else changed.",
            "Got it.",
        ];
        let mut wrong = Vec::new();
        for (texts, language, last) in [(&french[..], French, English), (&english[..], English, French)] {
            for text in texts {
                let mut guesser = Guesser::new(last);
                if guess(&mut guesser, text) != language {
                    wrong.push(*text);
                }
            }
        }
        assert!(wrong.is_empty(), "{wrong:?}");
    }

    #[test]
    fn a_word_of_both_languages_follows_the_conversation() {
        let mut guesser = Guesser::new(French);
        for text in ["GPU 4090", "Relance Docker.", "Ouvrez PowerShell.", "Courage !", "Installation"] {
            assert_eq!(guess(&mut guesser, text), French, "{text}");
        }
        guess(&mut guesser, "Here is what you need to know.");
        for text in ["GPU 4090", "Restart Docker.", "Open PowerShell.", "Installation"] {
            assert_eq!(guess(&mut guesser, text), English, "{text}");
        }
    }

    #[test]
    fn a_quoted_english_line_is_read_in_english() {
        let mut guesser = Guesser::new(French);
        let reply =
            ["Voici la phrase que tu dois traduire :", "The weather is very nice today in London.", "Exactement."];
        assert_eq!(guesser.reply(&reply.map(String::from)), [French, English, French]);
    }
}
