use crate::chat::mend;
use crate::source::unwrap_lines;
use crate::Result;
use regex::Regex;
use std::sync::LazyLock;

const LONGEST_PASSAGE: usize = 300;
const LONGEST_OPENING: usize = 450;
const LONGEST_SHORT_WORD: usize = 3;

static MARKER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s*(?:>\s*)*(?:(?:#{1,6}|[-*+•‣◦▪]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?)?").expect("valid pattern")
});

#[derive(Clone, Debug, PartialEq)]
pub enum Passage {
    Kept(String),
    Words(String),
}

impl Passage {
    pub fn text(&self) -> &str {
        match self {
            Self::Kept(text) | Self::Words(text) => text,
        }
    }

    pub fn words(&self) -> Option<&str> {
        match self {
            Self::Kept(_) => None,
            Self::Words(words) => Some(words),
        }
    }
}

fn is_sentence_end(line: &str, at: usize) -> bool {
    let (before, after) = line.split_at(at);
    let next = after.trim_start();
    if next.len() == after.len() || next.starts_with(char::is_lowercase) {
        return false;
    }
    let sentence = before.trim_end_matches(['"', '”', '»', '’', '\'', ')', '*', '_', ' ', '\u{a0}', '\u{202f}']);
    let Some(said) = sentence.strip_suffix('.') else { return sentence.ends_with(['!', '?', '…']) };
    let last = said.rsplit(|c: char| !c.is_alphanumeric()).next().unwrap_or_default();
    last.chars().count() > LONGEST_SHORT_WORD || last.ends_with(char::is_numeric) || last.is_empty()
}

fn first_passage(line: &str) -> &str {
    let Some((limit, _)) = line.char_indices().nth(LONGEST_PASSAGE) else { return line };
    let spaces = || line[..limit].rmatch_indices(char::is_whitespace).map(|(at, _)| at).filter(|&at| at > 0);
    let sentence = spaces().find(|&at| is_sentence_end(line, at));
    let breath = || spaces().find(|&at| line[..at].ends_with([',', ';', ':']));
    line[..sentence.or_else(breath).or_else(|| spaces().next()).unwrap_or(limit)].trim_end()
}

fn add(passages: &mut Vec<Passage>, kept: &str) {
    match passages.last_mut() {
        _ if kept.is_empty() => {}
        Some(Passage::Kept(last)) => last.push_str(kept),
        _ => passages.push(Passage::Kept(kept.to_string())),
    }
}

fn add_words(passages: &mut Vec<Passage>, text: &str) {
    let mut rest = text.trim_start();
    add(passages, &text[..text.len() - rest.len()]);
    while rest.contains(char::is_alphabetic) {
        let passage = first_passage(rest).trim_end();
        passages.push(Passage::Words(passage.to_string()));
        let after = &rest[passage.len()..];
        rest = after.trim_start();
        add(passages, &after[..after.len() - rest.len()]);
    }
    add(passages, rest);
}

pub fn passages(text: &str, pages: bool) -> Vec<Passage> {
    let mended = mend(text);
    let text = if pages { mended } else { unwrap_lines(&mended) };
    let mut passages = Vec::new();
    let mut in_code = false;
    for (number, line) in text.lines().enumerate() {
        if number > 0 {
            add(&mut passages, "\n");
        }
        let fence = !pages && ["```", "~~~"].iter().any(|mark| line.trim_start().starts_with(mark));
        if fence || in_code {
            add(&mut passages, line);
        } else if pages {
            add_words(&mut passages, line);
        } else if line.trim_start().starts_with('|') {
            for cell in line.split_inclusive('|') {
                let words = cell.strip_suffix('|').unwrap_or(cell);
                add_words(&mut passages, words);
                add(&mut passages, &cell[words.len()..]);
            }
        } else {
            let marker = MARKER.find(line).map_or(0, |marker| marker.end());
            add(&mut passages, &line[..marker]);
            add_words(&mut passages, &line[marker..]);
        }
        in_code ^= fence;
    }
    passages
}

pub fn opening(passages: &[Passage]) -> &[Passage] {
    let mut room = LONGEST_OPENING;
    let mut started = false;
    let end = passages.iter().position(|passage| {
        let length = passage.words().map_or(0, |words| words.chars().count());
        let full = started && length > room;
        started |= length > 0;
        room = room.saturating_sub(length);
        full
    });
    &passages[..end.unwrap_or(passages.len())]
}

pub fn joined(
    passages: &[Passage],
    translate: &mut dyn FnMut(&str) -> Result<Option<String>>,
    tell: &mut dyn FnMut(&str, f32),
) -> Result<Option<String>> {
    let all = passages.iter().filter_map(Passage::words).map(str::len).sum::<usize>().max(1);
    let (mut done, mut told) = (0, 0);
    let mut text = String::new();
    for passage in passages {
        let Some(words) = passage.words() else {
            text.push_str(passage.text());
            continue;
        };
        let Some(translation) = translate(words)? else { return Ok(None) };
        text.push_str(if translation.is_empty() { words } else { &translation });
        done += words.len();
        tell(&text[told..], done as f32 / all as f32);
        told = text.len();
    }
    Ok(Some(text.trim_end().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shouted(text: &str, pages: bool) -> String {
        joined(&passages(text, pages), &mut |words| Ok(Some(words.to_uppercase())), &mut |_, _| {}).unwrap().unwrap()
    }

    #[test]
    fn the_structure_of_a_text_is_never_translated() {
        let text = "# Titre\n\n1. un\n- [x] deux\n> cité\n\n| nom | 12 |\n|---|---|\n\n```\nlet code = 1;\n```\n  fin";
        let expected =
            "# TITRE\n\n1. UN\n- [x] DEUX\n> CITÉ\n\n| NOM | 12 |\n|---|---|\n\n```\nlet code = 1;\n```\n  FIN";
        assert_eq!(shouted(text, false), expected);
    }

    #[test]
    fn a_line_cut_by_hand_is_translated_in_one_go() {
        assert_eq!(passages("Une phrase\ncoupée.", false), [Passage::Words("Une phrase coupée.".into())]);
        assert_eq!(passages("12 345,50\n***", false), [Passage::Kept("12 345,50\n***".into())]);
        assert!(passages("", false).is_empty());
    }

    #[test]
    fn the_lines_of_a_page_have_no_markup() {
        assert_eq!(passages("- Oui.\n```", true)[0], Passage::Words("- Oui.".into()));
        assert_eq!(shouted("- Oui.\nNon.", true), "- OUI.\nNON.");
    }

    #[test]
    fn a_long_line_is_cut_between_its_sentences() {
        let sentence = "Le dossier de M. Dupont et de Mme. Durand est complet depuis hier. ";
        let text = sentence.repeat(12);
        let found = passages(text.trim(), false);
        let words: Vec<&str> = found.iter().filter_map(Passage::words).collect();
        assert!(words.len() > 2);
        assert!(words.iter().all(|words| words.chars().count() <= LONGEST_PASSAGE && words.ends_with("hier.")));
        assert_eq!(found.iter().map(Passage::text).collect::<String>(), text.trim());
        let endless = "é".repeat(LONGEST_PASSAGE * 2);
        assert_eq!(passages(&endless, false).iter().filter_map(Passage::words).count(), 2);
    }

    #[test]
    fn the_opening_is_made_of_whole_passages() {
        let line = "Une phrase assez longue pour remplir un peu la page du livre. ";
        let text = [line.repeat(3), line.repeat(3), line.repeat(3)].join("\n");
        let all = passages(&text, false);
        let first = opening(&all);
        assert_eq!(first.iter().filter_map(Passage::words).count(), 2);
        assert_eq!(first[0], all[0]);
        assert_eq!(opening(&passages("Un.\nDeux.", false)).len(), 3);
    }

    #[test]
    fn a_stop_gives_no_text_and_an_empty_answer_keeps_the_source() {
        let passages = passages("Un.\nDeux.", false);
        let mut left = 1;
        let stopped = joined(
            &passages,
            &mut |words| {
                Ok((left > 0).then(|| {
                    left -= 1;
                    words.into()
                }))
            },
            &mut |_, _| {},
        );
        assert_eq!(stopped.unwrap(), None);
        let mut told = Vec::new();
        let kept = joined(&passages, &mut |_| Ok(Some(String::new())), &mut |text, share| {
            told.push((text.to_string(), share))
        });
        assert_eq!(kept.unwrap().unwrap(), "Un.\nDeux.");
        assert_eq!(told, [("Un.".to_string(), 3.0 / 8.0), ("\nDeux.".to_string(), 1.0)]);
    }
}
