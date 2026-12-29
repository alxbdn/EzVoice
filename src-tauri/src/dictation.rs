use crate::microphone;
use ezvoice_engine::dictation::{level, without_fillers, Pieces};
use ezvoice_engine::transcriber::Transcriber;
use serde::Serialize;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

const KEPT_LOADED: Duration = Duration::from_secs(5 * 60);

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Heard {
    Level(f32),
    Text(String),
}

#[derive(Default)]
struct Model {
    transcriber: Mutex<Option<Transcriber>>,
    uses: AtomicU64,
}

#[derive(Default)]
pub struct Dictations {
    model: Arc<Model>,
    stopped: AtomicU64,
    forgotten: AtomicU64,
}

impl Dictations {
    pub fn stop(&self, id: u64, forget: bool) {
        self.stopped.fetch_max(id, Ordering::Relaxed);
        if forget {
            self.forgotten.fetch_max(id, Ordering::Relaxed);
        }
    }

    fn is_wanted(&self, id: u64) -> bool {
        self.forgotten.load(Ordering::Relaxed) < id
    }

    pub fn run(&self, id: u64, folder: &Path, threads: usize, tell: &(dyn Fn(Heard) + Sync)) -> Result<(), String> {
        let (sender, pieces) = channel();
        let outcome = std::thread::scope(|scope| {
            let writer = scope.spawn(|| self.write_down(id, folder, threads, pieces, tell));
            let mut cut = Pieces::default();
            let recorded = microphone::record(&|| self.stopped.load(Ordering::Relaxed) < id, &mut |sound| {
                tell(Heard::Level(level(sound)));
                if let Some(piece) = cut.push(sound) {
                    let _ = sender.send(piece);
                }
            });
            if let Some(piece) = cut.finish() {
                let _ = sender.send(piece);
            }
            drop(sender);
            let written = writer.join().unwrap_or_else(|_| Err("the transcription stopped".into()));
            recorded.and(written)
        });
        self.unload_later();
        outcome
    }

    fn write_down(
        &self,
        id: u64,
        folder: &Path,
        threads: usize,
        pieces: Receiver<Vec<f32>>,
        tell: &(dyn Fn(Heard) + Sync),
    ) -> Result<(), String> {
        self.model.uses.fetch_add(1, Ordering::Relaxed);
        let mut loaded = self.model.transcriber.lock().unwrap_or_else(PoisonError::into_inner);
        let transcriber = match &mut *loaded {
            Some(transcriber) => transcriber,
            empty => empty.insert(Transcriber::load(folder, threads).map_err(|error| error.to_string())?),
        };
        for piece in pieces {
            if !self.is_wanted(id) {
                break;
            }
            let text = without_fillers(&transcriber.transcribe(&piece).map_err(|error| error.to_string())?);
            if !text.is_empty() && self.is_wanted(id) {
                tell(Heard::Text(text));
            }
        }
        Ok(())
    }

    fn unload_later(&self) {
        let model = self.model.clone();
        let uses = model.uses.load(Ordering::Relaxed);
        std::thread::spawn(move || {
            std::thread::sleep(KEPT_LOADED);
            let mut loaded = model.transcriber.lock().unwrap_or_else(PoisonError::into_inner);
            if model.uses.load(Ordering::Relaxed) == uses {
                *loaded = None;
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_dictation_that_was_stopped_first_never_starts_and_the_next_one_does() {
        let dictations = Dictations::default();
        dictations.stop(5, true);
        assert!(!dictations.is_wanted(5));
        assert!(dictations.is_wanted(6));
        dictations.stop(6, false);
        assert!(dictations.is_wanted(6));
        assert_eq!(dictations.stopped.load(Ordering::Relaxed), 6);
    }

    #[test]
    fn a_missing_model_is_an_error() {
        let dictations = Dictations::default();
        dictations.stop(1, false);
        assert!(dictations.run(1, Path::new("nowhere"), 1, &|_| {}).is_err());
    }
}
