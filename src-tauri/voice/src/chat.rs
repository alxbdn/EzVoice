use crate::language::Language;
use crate::text::spoken_form;
use regex::{Captures, Regex};
use std::sync::LazyLock;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

const EXTENSIONS: &str = "py|js|ts|tsx|jsx|json|jsonl|yml|yaml|toml|md|txt|sh|bash|ps1|bat|rs|go|java|cpp|hpp|cs|php|rb|\
exe|dll|msi|deb|iso|img|pdf|epub|docx|xlsx|pptx|csv|sql|db|xml|html|css|svg|png|jpg|jpeg|gif|webp|mp3|mp4|wav|zip|tar|gz|\
log|env|ini|cfg|conf|lock|gguf|safetensors|onnx|service|com|org|net|fr|io|dev|ai|eu|gov|edu";
const BROKEN_LETTERS: &[(&str, &str)] = &[
    ("\u{19e}", "tf"),
    ("\u{19f}", "ti"),
    ("\u{1a2}", "tî"),
    ("\u{1a3}", "tï"),
    ("\u{1a9}", "tt"),
    ("\u{1aa}", "ttf"),
    ("\u{1ab}", "tti"),
    ("\u{1ae}", "ttî"),
];

const READ_AS_WORDS: &[&str] = &[
    "km", "cm", "mm", "dm", "nm", "kg", "mg", "ml", "cl", "ms", "kb", "mb", "gb", "tb", "hz", "db", "vs", "mr", "mrs",
    "dr", "st", "ft", "hmm", "mm", "pst", "psst", "brr", "grr", "pfff", "pff", "nth", "th",
];

const UNIT_LETTERS: &str = "ghlmst";

macro_rules! pattern {
    ($name:ident, $text:expr) => {
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($text).expect("valid pattern"));
    };
}

pattern!(CODE_BLOCK, r"(?s)(?:```|~~~).*?(?:```|~~~|$)");
pattern!(LINK, r"!?\[([^\]]*)\]\([^)]*\)");
pattern!(TAG, r"</?[a-zA-Z][^<>]*>");
pattern!(LINE_START, r"^\s*(?:>\s*)*(?:#{1,6}\s+|[-*+•‣◦▪]\s+(?:\[[ xX]\]\s+)?)?");
pattern!(RULE, r"^[\s|:*_=-]*$");
pattern!(STRONG, r"\*\*|~~|`+|\\([*_#`])");
pattern!(LIGHT, r"(^|[^\w*])[*_]([^\s*_](?:[^*_]*[^\s*_])?)[*_]($|[^\w*])");
pattern!(ADDRESS, r"\b(?:https?|wss?|ftp)://(?:www\.)?([^\s/?#)>,]+)[^\s)>,]*");
pattern!(UNIX_PATH, r#"(^|[\s("'])(?:~|\.{1,2})?(?:/[\w.@-]+)*/([\w@-][\w.@-]*[\w@-]|[\w@])/?"#);
pattern!(WINDOWS_PATH, r"\b[A-Za-z]:(?:\\[\w.@ -]+)*\\([\w.@-]*\w)\\?");
static NESTED_FILE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"\b[\w.-]+/(?:[\w.-]+/)*([\w-]+\.(?:{EXTENSIONS}))\b")).expect("valid pattern")
});
static FILE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"(^|[^\w.])((?:\.?[\w-]+)(?:\.[\w-]+)*)\.({EXTENSIONS})\b")).expect("valid pattern")
});
pattern!(HIDDEN_FILE, r"(^|\s)\.([a-z]\w+)");
pattern!(FLAG, r"(^|\s)--?([A-Za-z][\w-]*)");
pattern!(VERSION_AFTER_WORD, r"\b([Vv]ersion )v(\d)");
pattern!(VERSION, r"(^|[\s(])[vV](\d+(?:\.\d+)*)\b");
pattern!(DOTTED, r"\b\d+(?:\.\d+){2,}\b");
pattern!(SIZE, r"\b(\d+)\s?[x×]\s?(\d+)\b");
pattern!(TIMES, r"\b(\d+(?:[.,]\d+)?)\s?[x×](\s|$|[.,;!?)])");
pattern!(CARD, r"\b(RTX|GTX|RX)\s?(\d0)([1-9]0)\b");
pattern!(LETTERS_DIGITS, r"\b([A-Za-z]{2,})(\d+)\b");
pattern!(DIGITS_LETTER, r"\b(\d+)([BKM])\b");
pattern!(PARAMETERS, r"\b(\d+(?:[.,]\d+)?)\s?([BM])\s(?:de\s)?(param\p{L}*)");
pattern!(ALONE, r"(^|\d\s|[\s(,\x22])([b-z])($|[\s),.;:!?\x22])");
pattern!(IDENTIFIER, r"\b[a-z0-9]+(?:-[a-z0-9]+){2,}\b");
pattern!(NO_VOWEL, r"(^|[^\d\s]\s|[^\w\s'’])([b-df-hj-np-tv-xz]{2,5})\b");
pattern!(PER_SECOND, r"(\p{L}+)/s\b");
pattern!(ARROW, r"\s*(?:<?[-=]+>|[→⇒➜➡⟶↦])\s*");
pattern!(ABOUT, r"(^|[\s(])[~≈]\s?(\d)");
pattern!(KEYS, r"\b(Ctrl|Alt|Maj|Shift|Cmd|Win)\s?\+\s?");
pattern!(JOINED_WORDS, r"(\w)_+(\w)");
pattern!(PIPES, r"\s*\|\s*");
pattern!(MULTIPLIED, r"(\d)\s*\*\s*(\d)");
pattern!(PRODUCT_NAME, r"\b(?:[A-Z]{2,6}|\p{L}+\p{Ll}\p{Lu}\p{L}*)\b");

pub fn mend(text: &str) -> String {
    let mut mended = text.to_string();
    for (broken, letters) in BROKEN_LETTERS {
        mended = mended.replace(broken, letters);
    }
    mended.chars().flat_map(split_ligature).nfc().collect()
}

fn split_ligature(c: char) -> Vec<char> {
    match c {
        '\u{fb00}'..='\u{fb06}' | '\u{2160}'..='\u{217f}' => c.nfkc().collect(),
        '\u{a0}' | '\u{202f}' | '\u{2009}' => vec![' '],
        _ => vec![c],
    }
}

pub fn lines(reply: &str) -> Vec<String> {
    let mended = mend(reply);
    let prose = CODE_BLOCK.replace_all(&mended, "\n");
    prose.lines().map(plain_line).filter(|line| line.chars().any(char::is_alphanumeric)).collect()
}

fn plain_line(line: &str) -> String {
    if RULE.is_match(line) {
        return String::new();
    }
    let row = line.trim();
    let row = if row.starts_with('|') { row.trim_matches('|') } else { row };
    let line = LINE_START.replace(row, "");
    let line = LINK.replace_all(&line, "$1");
    let line = TAG.replace_all(&line, " ");
    let line = STRONG.replace_all(&line, "$1");
    let line = LIGHT.replace_all(&line, "$1$2$3");
    PIPES.replace_all(&line, ", ").trim().to_string()
}

const WORDS: &[(&str, [&str; 5])] = &[
    ("dot", ["punto", "Punkt", "punto", "ponto", "punt"]),
    ("by", ["por", "mal", "per", "por", "bij"]),
    ("times", ["por", "mal", "volte", "vezes", "keer"]),
    ("about", ["unos", "etwa", "circa", "cerca de", "ongeveer"]),
    ("per second", ["por segundo", "pro Sekunde", "al secondo", "por segundo", "per seconde"]),
    ("control", ["control", "Steuerung", "control", "control", "control"]),
    ("shift", ["mayúsculas", "Umschalt", "maiuscole", "shift", "shift"]),
    ("command", ["comando", "Befehl", "comando", "comando", "command"]),
    ("AI", ["IA", "KI", "IA", "IA", "AI"]),
    (" is not equal to ", [" distinto de ", " ungleich ", " diverso da ", " diferente de ", " niet gelijk aan "]),
    (" equals ", [" igual a ", " gleich ", " uguale a ", " igual a ", " is gelijk aan "]),
    (" at most ", [" como máximo ", " höchstens ", " al massimo ", " no máximo ", " hoogstens "]),
    (" at least ", [" como mínimo ", " mindestens ", " almeno ", " no mínimo ", " minstens "]),
];

fn translated(french: &'static str, english: &'static str, language: Language) -> &'static str {
    let known = WORDS.iter().find(|(word, _)| *word == english).map_or([english; 5], |(_, others)| *others);
    let [spanish, german, italian, portuguese, dutch] = known;
    language.pick([english, french, spanish, german, italian, portuguese, dutch])
}

pub fn say(line: &str, language: Language) -> String {
    let french = language == Language::French;
    let word = |fr: &'static str, en: &'static str| translated(fr, en, language);
    let point = word("point", "dot");

    let text = ADDRESS.replace_all(line, |c: &Captures| c[1].replace(':', ", port "));
    let text = WINDOWS_PATH.replace_all(&text, "$1");
    let text = UNIX_PATH.replace_all(&text, "$1$2");
    let text = NESTED_FILE.replace_all(&text, "$1");
    let text = FILE.replace_all(&text, |c: &Captures| {
        let name = c[2].trim_start_matches('.').replace(['-', '_'], " ").replace('.', &format!(" {point} "));
        format!("{}{name} {point} {}", &c[1], extension(&c[3]))
    });
    let text = HIDDEN_FILE.replace_all(&text, |c: &Captures| format!("{}{point} {}", &c[1], &c[2]));
    let text = ARROW.replace_all(&text, ", ");
    let text = FLAG.replace_all(&text, |c: &Captures| format!("{}{}", &c[1], c[2].replace('-', " ")));
    let text = VERSION_AFTER_WORD.replace_all(&text, "$1$2");
    let text = VERSION.replace_all(&text, "${1}version $2");
    let text = DOTTED.replace_all(&text, |c: &Captures| c[0].replace('.', &format!(" {point} ")));
    let text = CARD.replace_all(&text, word("$1 $2, $3", "$1 $2 $3"));
    let text = SIZE.replace_all(&text, |c: &Captures| format!("{} {} {}", &c[1], word("par", "by"), &c[2]));
    let text = TIMES.replace_all(&text, |c: &Captures| format!("{} {}{}", &c[1], word("fois", "times"), &c[2]));
    let text = MULTIPLIED.replace_all(&text, |c: &Captures| format!("{} {} {}", &c[1], word("fois", "times"), &c[2]));
    let text = ABOUT.replace_all(&text, |c: &Captures| format!("{}{} {}", &c[1], word("environ", "about"), &c[2]));
    let text = PER_SECOND.replace_all(&text, |c: &Captures| format!("{} {}", &c[1], word("par seconde", "per second")));
    let text = KEYS.replace_all(&text, |c: &Captures| {
        let key = match &c[1] {
            "Ctrl" => word("contrôle", "control"),
            "Maj" | "Shift" => word("majuscule", "shift"),
            "Win" => word("Windows", "Windows"),
            "Cmd" => word("commande", "command"),
            _ => "alt",
        };
        format!("{key} ")
    });
    let text = IDENTIFIER.replace_all(&text, |c: &Captures| {
        let parts = c[0].split('-').map(|part| if part == "ai" { word("IA", "AI") } else { part });
        parts.collect::<Vec<_>>().join(" ")
    });
    let text = NO_VOWEL.replace_all(&text, |c: &Captures| {
        let letters = if READ_AS_WORDS.contains(&&c[2]) { c[2].to_string() } else { c[2].to_uppercase() };
        format!("{}{letters}", &c[1])
    });
    let text = JOINED_WORDS.replace_all(&text, "$1 $2");
    let text = LETTERS_DIGITS.replace_all(&text, "$1 $2");
    let text = PARAMETERS.replace_all(&text, |c: &Captures| {
        let many = match (&c[2], french) {
            ("B", true) => "milliards de",
            ("M", true) => "millions de",
            ("B", false) => {
                language.pick(["billion", "", "mil millones de", "Milliarden", "miliardi di", "bilhões de", "miljard"])
            }
            _ => language.pick(["million", "", "millones de", "Millionen", "milioni di", "milhões de", "miljoen"]),
        };
        format!("{} {many} {}", &c[1], &c[3])
    });
    let text = DIGITS_LETTER.replace_all(&text, |c: &Captures| {
        let letter = if french && &c[2] == "B" { "bé" } else { &c[2] };
        format!("{} {letter}", &c[1])
    });
    let text = ALONE.replace_all(&text, |c: &Captures| {
        if c[1].starts_with(char::is_numeric) && UNIT_LETTERS.contains(&c[2]) {
            return c[0].to_string();
        }
        let letter = if language != Language::English && matches!(&c[2], "y" | "e" | "o") {
            c[2].to_string()
        } else {
            c[2].to_uppercase()
        };
        format!("{}{letter}{}", &c[1], &c[3])
    });
    let text = text.replace("VRAM", "vram").replace("LLM", "L L M");
    let text = text
        .replace("!=", word(" différent de ", " is not equal to "))
        .replace('≠', word(" différent de ", " is not equal to "))
        .replace("==", word(" égal ", " equals "))
        .replace("<=", word(" inférieur ou égal à ", " at most "))
        .replace('≤', word(" inférieur ou égal à ", " at most "))
        .replace(">=", word(" supérieur ou égal à ", " at least "))
        .replace('≥', word(" supérieur ou égal à ", " at least "));
    known_only(&spoken_form(&text, language), language)
}

fn extension(name: &str) -> String {
    let spelled = matches!(
        name,
        "py" | "js"
            | "ts"
            | "tsx"
            | "jsx"
            | "yml"
            | "md"
            | "txt"
            | "sh"
            | "rs"
            | "cpp"
            | "hpp"
            | "cs"
            | "php"
            | "rb"
            | "dll"
            | "msi"
            | "pdf"
            | "csv"
            | "sql"
            | "db"
            | "xml"
            | "html"
            | "css"
            | "svg"
            | "png"
            | "jpg"
            | "mp3"
            | "mp4"
            | "gz"
            | "gguf"
            | "fr"
            | "io"
            | "ai"
            | "eu"
    );
    if spelled {
        name.to_uppercase()
    } else {
        name.to_string()
    }
}

fn known_only(text: &str, language: Language) -> String {
    let mut known = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            'a'..='z' | 'A'..='Z' | ' ' | '.' | ',' | '!' | '?' | '\'' | '-' => known.push(c),
            _ if c.to_lowercase().all(|small| language.accented_letters().contains(small)) => known.push(c),
            '…' => known.push('.'),
            _ => {
                let base: String =
                    c.nfkd().filter(|part| !is_combining_mark(*part) && part.is_ascii_alphabetic()).collect();
                known.push_str(if base.is_empty() { " " } else { &base });
            }
        }
    }
    let spaced = known.split_whitespace().collect::<Vec<_>>().join(" ").replace(" ,", ",").replace(" .", ".");
    if spaced.chars().any(char::is_alphabetic) {
        spaced
    } else {
        String::new()
    }
}

pub fn words_that_tell_the_language(line: &str) -> String {
    let text = ADDRESS.replace_all(line, " ");
    let text = FILE.replace_all(&text, " ");
    let text = PRODUCT_NAME.replace_all(&text, " ");
    text.split_whitespace()
        .filter(|word| !word.contains(|c: char| c.is_ascii_digit() || matches!(c, '_' | '/' | '\\' | '=' | '@')))
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use Language::{English, French};

    fn spoken(reply: &str, language: Language) -> String {
        lines(reply).iter().map(|line| say(line, language)).collect::<Vec<_>>().join(" ")
    }

    #[test]
    fn chat_replies_become_plain_words() {
        for (reply, language, expected) in [
            ("## Étape 2 : Vérifier le résultat", French, "Étape deux, Vérifier le résultat."),
            ("**Important :** sauvegarde tes données 🚀", French, "Important, sauvegarde tes données."),
            ("CeƩe phrase a une leƩre cassée.", French, "Cette phrase a une lettre cassée."),
            ("L’eﬃcacité est là.", French, "L'efficacité est là."),
            ("Ouvre `server.py`, ligne 42.", French, "Ouvre server point PY, ligne quarante-deux."),
            ("Ta RTX 4090 a 24 Go.", French, "Ta RTX quarante, quatre-vingt-dix a vingt-quatre gigaoctets."),
            (
                "C'est 3x plus rapide → environ 50 ms.",
                French,
                "C'est trois fois plus rapide, environ cinquante millisecondes.",
            ),
            ("Va dans ~/atomic-offline/docker-compose.yml.", French, "Va dans docker compose point YML."),
            ("La version v1.8.1 est là.", French, "La version un point huit point un est là."),
            ("Fais Ctrl+C pour copier.", French, "Fais contrôle C pour copier."),
            ("Voir [la doc](https://example.com/a?b=1).", French, "Voir la doc."),
            ("Edit `server.py`, line 42.", English, "Edit server dot PY, line forty-two."),
            ("It is 3x faster.", English, "It is three times faster."),
            ("The bus costs 2.40 €.", English, "The bus costs two euros and forty cents."),
            ("La lettre c vient après la lettre b.", French, "La lettre C vient après la lettre B."),
            ("Relance ai-tts-offline et pocket-tts.", French, "Relance IA TTS offline et pocket-TTS."),
            ("Fais 5 km à pied, c'est-à-dire peu.", French, "Fais cinq kilomètres à pied, c'est-à-dire peu."),
            ("Le docker vs le pc en ssh.", French, "Le docker contre le PC en SSH."),
            ("Il y a de la VRAM.", French, "Il y a de la vram."),
            (
                "Un modèle de 30B de paramètres, ou 7B.",
                French,
                "Un modèle de trente milliards de paramètres, ou sept bé.",
            ),
            ("A 30B parameter model.", English, "A thirty billion parameter model."),
            ("Il répond en 1,5 s environ.", French, "Il répond en un virgule cinq seconde environ."),
            ("Attends 10 s, puis fais 5 m.", French, "Attends dix secondes, puis fais cinq mètres."),
            (
                "Mets 250 g de farine et 2 l d'eau.",
                French,
                "Mets deux cent cinquante grammes de farine et deux litres d'eau.",
            ),
            ("It answers in about 1.5 s.", English, "It answers in about one point five seconds."),
            ("Run 100 m with 5 g.", English, "Run one hundred meters with five grams."),
            ("Tarda 1,5 s.", Language::Spanish, "Tarda uno coma cinco segundos."),
            ("Es dauert 10 s.", Language::German, "Es dauert zehn Sekunden."),
            ("Écris et/ou lis à 5 km/h.", French, "Écris et ou lis à cinq kilomètres par heure."),
        ] {
            assert_eq!(spoken(reply, language), expected, "{reply}");
        }
    }

    #[test]
    fn only_letters_the_model_knows_are_left() {
        let hard = "Ω ≈ 3,14 • 日本語 ✅ <b>gras</b> {x} [y] #tag @moi \\n $a^2$ §4 ½ ™ «ok» a_b ẞ ł ñ 100% 5€ | t |";
        for language in Language::ALL {
            for line in lines(hard) {
                let said = say(&line, language);
                assert!(said.chars().all(|c| c.is_alphabetic() || " .,!?'-".contains(c)), "{said}");
            }
        }
    }

    #[test]
    fn code_tables_and_empty_replies_do_not_get_spelled() {
        assert_eq!(lines("Avant\n```py\nprint(1)\n```\nAprès"), ["Avant", "Après"]);
        assert_eq!(lines("| Nom | Âge |\n|---|---|\n| Léa | 12 |"), ["Nom, Âge", "Léa, 12"]);
        assert!(lines("🚀 ✅\n---\n***").is_empty());
    }
}
