use crate::transcriber::HEARD_RATE;
use regex::Regex;
use std::sync::LazyLock;

const FRAME: usize = HEARD_RATE / 50;
const PAUSE: usize = 15;
const SHORTEST_PIECE: usize = 10 * HEARD_RATE;
const LONGEST_PIECE: usize = 30 * HEARD_RATE;
const PAUSE_LEVEL: f32 = 0.12;
const QUIETEST_SPEECH: f32 = 0.002;

static FILLER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(^|[.!?…]\s+|,?\s*)\b(?:euh+|heu+|uhm*|hmm+|mmh+|ähm*|ehm+)\b(?:[,…]|\.{3})?(\s*)")
        .expect("valid pattern")
});

pub fn level(sound: &[f32]) -> f32 {
    (sound.iter().map(|sample| sample * sample).sum::<f32>() / sound.len().max(1) as f32).sqrt()
}

#[derive(Default)]
pub struct Pieces {
    sound: Vec<f32>,
    levels: Vec<f32>,
}

impl Pieces {
    pub fn push(&mut self, sound: &[f32]) -> Option<Vec<f32>> {
        self.sound.extend_from_slice(sound);
        let measured = self.levels.len() * FRAME;
        self.levels.extend(self.sound[measured..].as_chunks::<FRAME>().0.iter().map(|frame| level(frame)));
        let cut = self.place_to_cut()?;
        let rest = self.sound.split_off(cut * FRAME);
        self.levels.drain(..cut);
        speech(std::mem::replace(&mut self.sound, rest))
    }

    pub fn finish(self) -> Option<Vec<f32>> {
        speech(self.sound)
    }

    fn place_to_cut(&self) -> Option<usize> {
        if self.sound.len() < SHORTEST_PIECE {
            return None;
        }
        let from = SHORTEST_PIECE / FRAME / 2;
        let loudest = self.levels.iter().copied().fold(0.0, f32::max);
        let pauses = self.levels[from..].windows(PAUSE).map(|frames| frames.iter().copied().fold(0.0, f32::max));
        let (at, quietest) = pauses.enumerate().min_by(|a, b| a.1.total_cmp(&b.1))?;
        let is_pause = quietest <= (loudest * PAUSE_LEVEL).max(QUIETEST_SPEECH);
        (is_pause || self.sound.len() >= LONGEST_PIECE).then_some(from + at + PAUSE / 2)
    }
}

fn speech(sound: Vec<f32>) -> Option<Vec<f32>> {
    sound.chunks(FRAME).any(|frame| level(frame) > QUIETEST_SPEECH).then_some(sound)
}

pub fn without_fillers(text: &str) -> String {
    let clean = FILLER.replace_all(text, |found: &regex::Captures| {
        let before = &found[1];
        if before.is_empty() || before.starts_with(['.', '!', '?', '…']) {
            before.to_string()
        } else {
            found[2].to_string()
        }
    });
    let clean = clean.trim();
    let mut letters = clean.chars();
    match letters.next() {
        Some(first) if clean.len() < text.trim().len() => first.to_uppercase().chain(letters).collect(),
        _ => clean.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn voice(seconds: usize) -> Vec<f32> {
        (0..seconds * HEARD_RATE).map(|at| (at as f32 * 0.1).sin() * 0.2).collect()
    }

    fn cut(sound: &[f32]) -> Vec<usize> {
        let mut pieces = Pieces::default();
        let mut found: Vec<usize> =
            sound.chunks(800).filter_map(|part| pieces.push(part)).map(|part| part.len()).collect();
        found.extend(pieces.finish().map(|part| part.len()));
        found
    }

    #[test]
    fn a_long_dictation_is_cut_in_a_pause() {
        let sound = [voice(8), vec![0.0; HEARD_RATE], voice(8)].concat();
        let pieces = cut(&sound);
        assert_eq!(pieces.iter().sum::<usize>(), sound.len());
        assert_eq!(pieces.len(), 2);
        assert!((8 * HEARD_RATE..=9 * HEARD_RATE).contains(&pieces[0]), "{pieces:?}");
    }

    #[test]
    fn a_dictation_without_a_pause_is_cut_too() {
        let pieces = cut(&voice(70));
        assert_eq!(pieces.iter().sum::<usize>(), 70 * HEARD_RATE);
        assert!(pieces.iter().all(|piece| *piece <= LONGEST_PIECE + 800), "{pieces:?}");
    }

    #[test]
    fn silence_is_not_transcribed() {
        assert!(cut(&vec![0.0005; 40 * HEARD_RATE]).is_empty());
        assert!(cut(&[]).is_empty());
    }

    #[test]
    fn hesitations_are_left_out() {
        for (heard, kept) in [
            ("Euh, bonjour à tous.", "Bonjour à tous."),
            ("Je voudrais, euh, un café.", "Je voudrais un café."),
            ("Je euh... voudrais un café.", "Je voudrais un café."),
            ("So, uh, we can go.", "So we can go."),
            ("C'est un heureux hasard, umami.", "C'est un heureux hasard, umami."),
            ("Um carro, um barco.", "Um carro, um barco."),
        ] {
            assert_eq!(without_fillers(heard), kept);
        }
    }
}
