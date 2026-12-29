use crate::Result;
use ort::environment::Environment;
use ort::session::builder::GraphOptimizationLevel;
use ort::session::Session;
use ort::value::Tensor;
use std::path::{Path, PathBuf};

pub const HEARD_RATE: usize = 16_000;

pub const FILES: [&str; 4] = ["features.onnx", "encoder.onnx", "decoder.onnx", "vocabulary.txt"];
const BLANK: &str = "<blk>";
const WORD_START: char = '\u{2581}';
const LAYERS: usize = 2;
const WIDTH: usize = 640;
const MOST_TOKENS_AT_ONCE: usize = 10;
const SHORTEST_SOUND: usize = HEARD_RATE / 10;

pub struct Transcriber {
    features: Session,
    encoder: Session,
    decoder: Session,
    vocabulary: Vec<String>,
    blank: usize,
}

struct Memory {
    first: Vec<f32>,
    second: Vec<f32>,
}

fn load(environment: &Environment, path: &Path, threads: usize) -> Result<Session> {
    let builder = Session::builder(environment)?;
    let builder = builder.with_optimization_level(GraphOptimizationLevel::Level3).map_err(|error| error.to_string())?;
    let builder = builder.with_intra_threads(threads).map_err(|error| error.to_string())?;
    let mut builder = builder.with_intra_op_spinning(false).map_err(|error| error.to_string())?;
    Ok(builder.commit_from_file(path)?)
}

fn best(scores: &[f32]) -> usize {
    scores.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).map_or(0, |(at, _)| at)
}

fn read_vocabulary(text: &str) -> Vec<String> {
    text.lines().filter_map(|line| line.rsplit_once(' ')).map(|(token, _)| token.to_string()).collect()
}

fn joined(tokens: &[usize], vocabulary: &[String]) -> String {
    let pieces = tokens.iter().filter_map(|&token| vocabulary.get(token));
    let spoken = pieces.filter(|piece| !piece.starts_with("<|") && !(piece.starts_with('<') && piece.ends_with('>')));
    spoken.map(String::as_str).collect::<String>().replace(WORD_START, " ").trim().to_string()
}

pub fn is_ready(folder: &Path) -> bool {
    FILES.iter().all(|name| folder.join(name).is_file())
}

impl Transcriber {
    pub fn load(folder: impl Into<PathBuf>, threads: usize) -> Result<Self> {
        let folder = folder.into();
        let environment = ort::init().with_name("ezvoice").with_telemetry(false).build()?;
        let [features, encoder, decoder, vocabulary] = FILES.map(|name| folder.join(name));
        let vocabulary = read_vocabulary(&std::fs::read_to_string(vocabulary)?);
        let blank = vocabulary.iter().position(|token| token == BLANK).ok_or("the vocabulary has no blank")?;
        Ok(Self {
            features: load(&environment, &features, 1)?,
            encoder: load(&environment, &encoder, threads)?,
            decoder: load(&environment, &decoder, 1)?,
            vocabulary,
            blank,
        })
    }

    pub fn transcribe(&mut self, sound: &[f32]) -> Result<String> {
        if sound.len() < SHORTEST_SOUND {
            return Ok(String::new());
        }
        let (frames, width) = self.encode(sound)?;
        let tokens = self.decode(&frames, width)?;
        Ok(joined(&tokens, &self.vocabulary))
    }

    fn encode(&mut self, sound: &[f32]) -> Result<(Vec<f32>, usize)> {
        let waveform = Tensor::from_array(([1, sound.len()], sound.to_vec()))?;
        let length = Tensor::from_array(([1], vec![sound.len() as i64]))?;
        let mut features = self.features.run(ort::inputs!["waveforms" => waveform, "waveforms_lens" => length])?;
        let signal = features.remove("features").ok_or("no features")?;
        let length = features.remove("features_lens").ok_or("no length of features")?;
        let encoded = self.encoder.run(ort::inputs!["audio_signal" => signal, "length" => length])?;
        let (shape, values) = encoded["outputs"].try_extract_tensor::<f32>()?;
        let (_, lengths) = encoded["encoded_lengths"].try_extract_tensor::<i64>()?;
        let (width, stored) = (shape[1] as usize, shape[2] as usize);
        let used = (lengths[0].max(0) as usize).min(stored);
        let frames = (0..used).flat_map(|frame| (0..width).map(move |at| values[at * stored + frame])).collect();
        Ok((frames, width))
    }

    fn decode(&mut self, frames: &[f32], width: usize) -> Result<Vec<usize>> {
        let mut memory = Memory { first: vec![0.0; LAYERS * WIDTH], second: vec![0.0; LAYERS * WIDTH] };
        let (mut tokens, mut frame, mut at_once) = (Vec::new(), 0, 0);
        while (frame + 1) * width <= frames.len() {
            let sound = frames[frame * width..(frame + 1) * width].to_vec();
            let last = *tokens.last().unwrap_or(&self.blank);
            let outputs = self.decoder.run(ort::inputs![
                "encoder_outputs" => Tensor::from_array(([1, width, 1], sound))?,
                "targets" => Tensor::from_array(([1, 1], vec![last as i32]))?,
                "target_length" => Tensor::from_array(([1], vec![1_i32]))?,
                "input_states_1" => Tensor::from_array(([LAYERS, 1, WIDTH], memory.first.clone()))?,
                "input_states_2" => Tensor::from_array(([LAYERS, 1, WIDTH], memory.second.clone()))?,
            ])?;
            let (_, scores) = outputs["outputs"].try_extract_tensor::<f32>()?;
            let (words, durations) = scores.split_at(self.vocabulary.len());
            let (token, step) = (best(words), best(durations));
            if token != self.blank {
                memory.first = outputs["output_states_1"].try_extract_tensor::<f32>()?.1.to_vec();
                memory.second = outputs["output_states_2"].try_extract_tensor::<f32>()?.1.to_vec();
                tokens.push(token);
                at_once += 1;
            }
            let stuck = step == 0 && (token == self.blank || at_once == MOST_TOKENS_AT_ONCE);
            frame += step + usize::from(stuck);
            if step > 0 || stuck {
                at_once = 0;
            }
        }
        Ok(tokens)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_become_words() {
        let vocabulary = read_vocabulary("<unk> 0\n<|nospeech|> 1\n▁Bon 2\njour 3\n, 4\n▁ça 5\n<blk> 6\n");
        assert_eq!(vocabulary.len(), 7);
        assert_eq!(joined(&[1, 2, 3, 4, 5, 0], &vocabulary), "Bonjour, ça");
    }

    #[test]
    fn dictation_is_ready_when_all_its_files_are_there() {
        let folder = std::env::temp_dir().join(format!("ezvoice-dictation-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        for name in FILES {
            assert!(!is_ready(&folder));
            std::fs::write(folder.join(name), "").unwrap();
        }
        assert!(is_ready(&folder));
        std::fs::remove_dir_all(folder).unwrap();
    }
}
