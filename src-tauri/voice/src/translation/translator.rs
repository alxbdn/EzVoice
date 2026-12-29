use super::network::{Memory, Network};
use crate::language::Language;
use crate::Result;
use std::path::{Path, PathBuf};
use tokenizers::Tokenizer;

const ROOM: usize = 1024;
const START: &str = "<｜hy_begin▁of▁sentence｜>";
const ASK: &str = "<｜hy_User｜>";
const ANSWER: &str = "<｜hy_Assistant｜>";
const END: &str = "<｜hy_place▁holder▁no▁2｜>";
pub const FILES: [&str; 2] = ["weights.gguf", "tokenizer.json"];

pub fn is_ready(folder: &Path) -> bool {
    FILES.iter().all(|name| folder.join(name).is_file())
}

fn request(from: Language, into: Language) -> String {
    let [from, into] = [from, into]
        .map(|language| language.pick(["English", "French", "Spanish", "German", "Italian", "Portuguese", "Dutch"]));
    format!("{ASK}Translate the following segment from {from} into {into}, without additional explanation.\n\n")
}

fn most_likely(scores: &[f32]) -> u32 {
    let best = scores.iter().enumerate().max_by(|(_, one), (_, other)| one.total_cmp(other));
    best.map_or(0, |(token, _)| token as u32)
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Turn {
    pub source: String,
    pub translation: String,
}

pub struct Translator {
    network: Network,
    marks: Tokenizer,
    words: Tokenizer,
    end: u32,
    memory: Memory,
    last: Option<((Language, Language), Turn)>,
}

impl Translator {
    pub fn load(folder: &Path) -> Result<Self> {
        let [weights, tokenizer]: [PathBuf; 2] = FILES.map(|name| folder.join(name));
        let marks = Tokenizer::from_file(tokenizer)?;
        let mut words = marks.clone();
        words.set_encode_special_tokens(true);
        let end = marks.token_to_id(END).ok_or("the translation tokenizer has no end")?;
        let network = Network::load(&weights)?;
        let memory = network.memory(ROOM)?;
        Ok(Self { network, marks, words, end, memory, last: None })
    }

    fn tokens(&self, tokenizer: &Tokenizer, text: &str) -> Result<Vec<u32>> {
        Ok(tokenizer.encode(text, false)?.get_ids().to_vec())
    }

    fn question(&self, source: &[u32], from: Language, into: Language) -> Result<Vec<u32>> {
        let request = self.tokens(&self.marks, &request(from, into))?;
        Ok([request.as_slice(), source, &self.tokens(&self.marks, ANSWER)?].concat())
    }

    fn start(&self, before: Option<&Turn>, from: Language, into: Language) -> Result<Vec<u32>> {
        let mut start = self.tokens(&self.marks, START)?;
        if let Some(before) = before {
            start.extend(self.question(&self.tokens(&self.words, &before.source)?, from, into)?);
            start.extend(self.tokens(&self.words, &before.translation)?);
            start.push(self.end);
        }
        Ok(start)
    }

    pub fn translate(
        &mut self,
        text: &str,
        before: Option<&Turn>,
        (from, into): (Language, Language),
        goes_on: &dyn Fn() -> bool,
    ) -> Result<Option<String>> {
        let source = self.tokens(&self.words, text)?;
        let question = self.question(&source, from, into)?;
        let longest = source.len() * 2 + 32;
        let needed = question.len() + longest;
        let last = self.last.take();
        let follows =
            before.is_some_and(|before| last.is_some_and(|(pair, turn)| pair == (from, into) && turn == *before));
        let mut asked = vec![self.end];
        if !follows || self.memory.used() + 1 + needed > self.memory.room() {
            self.memory.back_to(0);
            asked = self.start(before, from, into)?;
            if asked.len() + needed > self.memory.room() {
                asked = self.start(None, from, into)?;
            }
        }
        asked.extend(question);
        if asked.len() + longest > self.memory.room() {
            return Ok(Some(String::new()));
        }
        let mut scores = self.network.read_tokens(&asked, &mut self.memory)?;
        let mut said = Vec::new();
        while said.len() < longest {
            if !goes_on() {
                return Ok(None);
            }
            let token = most_likely(&scores);
            if token == self.end {
                let translation = self.words.decode(&said, true)?.trim().to_string();
                self.last = Some(((from, into), Turn { source: text.into(), translation: translation.clone() }));
                return Ok(Some(translation));
            }
            said.push(token);
            scores = self.network.read_tokens(&[token], &mut self.memory)?;
        }
        Ok(Some(String::new()))
    }
}
