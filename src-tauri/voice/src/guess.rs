use crate::chat::words_that_tell_the_language;
use crate::language::Language;
use lingua::{LanguageDetector, LanguageDetectorBuilder};

const SURE: f64 = 0.65;
const SURE_FROM_TWO_WORDS: f64 = 0.8;
const SURE_ENOUGH_TO_SWITCH: f64 = 0.9;
const WORDS_TO_SWITCH: usize = 4;
const WORDS_TO_SWITCH_TO_A_RARE_ONE: usize = 7;
const WEIGHT_OF_A_WORD: f64 = 6.0;
const SMALLEST_SHARE: f64 = 0.0001;
const LONGEST_SAMPLE: usize = 20_000;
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
const SPANISH_WORDS: &[&str] = &[
    "el", "la", "los", "las", "un", "una", "unos", "unas", "del", "al", "de", "y", "e", "o", "en", "que", "es", "son",
    "está", "están", "con", "por", "para", "no", "sí", "su", "sus", "se", "lo", "le", "más", "pero", "como", "muy",
    "hola", "gracias", "bueno", "buenos", "buenas", "días", "este", "esta", "esto", "yo", "tú", "él", "ella", "hay",
    "fue", "era", "también", "cuando", "donde", "porque", "todo", "todos", "vamos", "perfecto", "adiós", "mi", "tu",
];
const GERMAN_WORDS: &[&str] = &[
    "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "und", "oder", "ist", "sind",
    "war", "waren", "nicht", "mit", "von", "zu", "zum", "zur", "auf", "für", "im", "am", "in", "an", "es", "er", "sie",
    "wir", "ich", "du", "ihr", "auch", "wie", "was", "aber", "wenn", "noch", "nach", "bei", "als", "dass", "danke",
    "hallo", "guten", "ja", "nein", "sehr", "gut", "hier", "hat", "haben", "wird", "werden", "kein", "keine",
];
const ITALIAN_WORDS: &[&str] = &[
    "il",
    "lo",
    "la",
    "gli",
    "le",
    "i",
    "un",
    "uno",
    "una",
    "di",
    "del",
    "della",
    "dei",
    "delle",
    "e",
    "ed",
    "è",
    "sono",
    "che",
    "non",
    "per",
    "con",
    "da",
    "dal",
    "in",
    "nel",
    "nella",
    "al",
    "alla",
    "si",
    "sì",
    "ma",
    "più",
    "come",
    "anche",
    "ciao",
    "grazie",
    "buongiorno",
    "questo",
    "questa",
    "io",
    "tu",
    "lui",
    "lei",
    "noi",
    "era",
    "ha",
    "ho",
    "molto",
    "bene",
    "perché",
    "quando",
    "dove",
    "tutto",
    "tutti",
    "ecco",
    "perfetto",
    "mi",
    "ti",
    "suo",
    "sua",
];
const PORTUGUESE_WORDS: &[&str] = &[
    "o", "a", "os", "as", "um", "uma", "uns", "umas", "do", "da", "dos", "das", "de", "e", "é", "são", "está", "em",
    "no", "na", "nos", "nas", "que", "não", "sim", "com", "por", "para", "se", "seu", "sua", "mais", "mas", "como",
    "muito", "olá", "obrigado", "obrigada", "bom", "boa", "dia", "este", "esta", "isso", "eu", "você", "ele", "ela",
    "foi", "era", "também", "quando", "onde", "porque", "tudo", "todos", "ao", "aos", "à", "às", "pelo", "pela",
];
const DUTCH_WORDS: &[&str] = &[
    "de", "het", "een", "en", "of", "is", "zijn", "was", "waren", "niet", "met", "van", "te", "op", "voor", "in",
    "aan", "er", "ik", "je", "jij", "hij", "zij", "ze", "wij", "we", "dat", "dit", "die", "deze", "ook", "als", "maar",
    "om", "bij", "naar", "uit", "over", "wat", "hoe", "hallo", "bedankt", "dank", "goed", "goede", "ja", "nee",
    "heeft", "hebben", "wordt", "worden", "geen", "mijn", "jouw", "zeer", "heel", "nog", "waar", "wanneer", "alles",
];
const FRENCH_ELISIONS: &[&str] = &["l'", "d'", "c'", "qu'", "j'", "n'", "s'", "m'", "t'"];
const ITALIAN_ELISIONS: &[&str] = &["l'", "un'", "dell'", "all'", "nell'", "dall'", "sull'", "c'", "d'", "quell'"];
const OWN_LETTERS: [&str; 7] = ["", "éèêëàâùûîïôçœ", "áéíóúñ¿¡", "äöüß", "àèéìòù", "áâãàçéêíóôõú", "ëéï"];
const WORDS: [&[&str]; 7] =
    [ENGLISH_WORDS, FRENCH_WORDS, SPANISH_WORDS, GERMAN_WORDS, ITALIAN_WORDS, PORTUGUESE_WORDS, DUTCH_WORDS];

pub struct Guesser {
    detector: Option<LanguageDetector>,
    known: Vec<Language>,
    last: Language,
}

fn named(language: Language) -> lingua::Language {
    use lingua::Language::{Dutch, English, French, German, Italian, Portuguese, Spanish};
    language.pick([English, French, Spanish, German, Italian, Portuguese, Dutch])
}

impl Guesser {
    pub fn new(known: &[Language], first: Language) -> Self {
        let names: Vec<_> = known.iter().map(|language| named(*language)).collect();
        let detector = (names.len() > 1).then(|| LanguageDetectorBuilder::from_languages(&names).build());
        Self { detector, known: known.to_vec(), last: first }
    }

    pub fn start(&mut self, first: Language) {
        self.last = if self.known.contains(&first) { first } else { *self.known.first().unwrap_or(&first) };
    }

    pub fn reply(&mut self, lines: &[String]) -> Vec<Language> {
        let whole = opening(lines);
        let needed = if whole.split_whitespace().count() <= 2 { SURE_FROM_TWO_WORDS } else { SURE };
        if let Some((language, _)) = self.best(&whole).filter(|&(_, share)| share >= needed) {
            self.last = language;
        }
        lines.iter().map(|line| self.line(line)).collect()
    }

    fn line(&self, line: &str) -> Language {
        let words = line.split_whitespace().count();
        match self.best(line) {
            Some((language, share)) if share >= SURE_ENOUGH_TO_SWITCH && words >= words_to_switch(language) => language,
            _ => self.last,
        }
    }

    fn best(&self, text: &str) -> Option<(Language, f64)> {
        let words = words_that_tell_the_language(text);
        if !words.chars().any(char::is_alphabetic) {
            return None;
        }
        let detector = self.detector.as_ref()?;
        let told = typical_words(&words, &self.known);
        let most = told.iter().copied().max()?;
        let shares = self.known.iter().zip(told).map(|(&language, count)| {
            let share = detector.compute_language_confidence(&words, named(language)).max(SMALLEST_SHARE);
            (language, share * WEIGHT_OF_A_WORD.powi(count - most))
        });
        let shares: Vec<_> = shares.collect();
        let all: f64 = shares.iter().map(|(_, share)| share).sum();
        shares.into_iter().map(|(language, share)| (language, share / all)).max_by(|a, b| a.1.total_cmp(&b.1))
    }
}

fn typical_words(text: &str, known: &[Language]) -> Vec<i32> {
    let text = text.to_lowercase().replace('’', "'");
    let words: Vec<&str> =
        text.split(|c: char| !c.is_alphabetic() && c != '\'').filter(|word| !word.is_empty()).collect();
    let count = |&language: &Language| words.iter().map(|word| i32::from(tells(word, language))).sum();
    known.iter().map(count).collect()
}

fn words_to_switch(language: Language) -> usize {
    if matches!(language, Language::English | Language::French) {
        WORDS_TO_SWITCH
    } else {
        WORDS_TO_SWITCH_TO_A_RARE_ONE
    }
}

fn opening(lines: &[String]) -> String {
    let mut text = String::new();
    for line in lines {
        text.push_str(line);
        text.push(' ');
        if text.len() > LONGEST_SAMPLE {
            break;
        }
    }
    text
}

fn tells(word: &str, language: Language) -> bool {
    let elisions = match language {
        Language::French => FRENCH_ELISIONS,
        Language::Italian => ITALIAN_ELISIONS,
        _ => &[],
    };
    WORDS[language as usize].contains(&word)
        || elisions.iter().any(|start| word.starts_with(start))
        || word.contains(|c| OWN_LETTERS[language as usize].contains(c))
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
                let mut guesser = Guesser::new(&[English, French], last);
                if guess(&mut guesser, text) != language {
                    wrong.push(*text);
                }
            }
        }
        assert!(wrong.is_empty(), "{wrong:?}");
    }

    #[test]
    fn a_word_of_both_languages_follows_the_conversation() {
        let mut guesser = Guesser::new(&[English, French], French);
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
        let mut guesser = Guesser::new(&[English, French], French);
        let reply =
            ["Voici la phrase que tu dois traduire :", "The weather is very nice today in London.", "Exactement."];
        assert_eq!(guesser.reply(&reply.map(String::from)), [French, English, French]);
    }

    #[test]
    fn a_document_is_known_among_seven_languages() {
        for (language, text) in [
            (English, "The old port wakes up slowly. Fishermen unload their boxes."),
            (French, "Le vieux port se réveille doucement. Les pêcheurs déchargent leurs caisses."),
            (Language::Spanish, "El viejo puerto despierta despacio. Los pescadores descargan sus cajas."),
            (Language::German, "Der alte Hafen erwacht langsam. Die Fischer entladen ihre Kisten."),
            (Language::Italian, "Il vecchio porto si sveglia piano. I pescatori scaricano le casse."),
            (Language::Portuguese, "O velho porto acorda devagar. Os pescadores descarregam as caixas."),
            (Language::Dutch, "De oude haven ontwaakt langzaam. De vissers lossen hun kisten."),
        ] {
            let mut guesser = Guesser::new(&Language::ALL, French);
            assert_eq!(guess(&mut guesser, text), language, "{text}");
        }
    }

    #[test]
    fn short_french_lines_stay_french_among_seven_languages() {
        let mut guesser = Guesser::new(&Language::ALL, French);
        let reply = ["Le résultat est dans le tableau.", "Conclusion", "Total : 12", "Parfait !", "La table 3"];
        assert_eq!(guesser.reply(&reply.map(String::from)), [French; 5]);
    }

    #[test]
    fn words_shared_by_languages_do_not_hide_the_right_one() {
        for (language, text) in [
            (French, "Le vieux port se réveille doucement."),
            (French, "Le vieux port se réveille doucement. The old port wakes up slowly."),
            (French, "Elle se lève tôt en été."),
            (Language::Spanish, "El viejo puerto se despierta despacio."),
            (Language::Italian, "Il vecchio porto si sveglia piano."),
            (Language::Portuguese, "O velho porto acorda devagar."),
        ] {
            for first in [English, Language::Dutch] {
                let mut guesser = Guesser::new(&Language::ALL, first);
                assert_eq!(guess(&mut guesser, text), language, "{text}");
            }
        }
    }

    #[test]
    fn a_long_text_keeps_its_language() {
        let text = "Le vieux port se réveille doucement et les bateaux partent. ".repeat(500);
        let mut guesser = Guesser::new(&Language::ALL, English);
        assert_eq!(guess(&mut guesser, &text), French);
    }
}
