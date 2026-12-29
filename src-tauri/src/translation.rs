use ezvoice_engine::language::Language;
use ezvoice_engine::translation::passages::{joined, Passage};
use ezvoice_engine::translation::translator::{Translator, Turn};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

const KEPT_LOADED: Duration = Duration::from_secs(5 * 60);
const MOST_KNOWN: usize = 20_000;

type Outcome<T> = Result<T, String>;

#[derive(PartialEq, Eq, Hash)]
struct Request {
    languages: (Language, Language),
    before: String,
    words: String,
}

#[derive(Clone, Serialize)]
pub struct Told {
    pub text: String,
    pub share: f32,
}

#[derive(Serialize)]
pub struct Translation {
    pub text: String,
    pub whole: bool,
}

#[derive(Default)]
struct Model {
    translator: Mutex<Option<Translator>>,
    uses: AtomicU64,
}

#[derive(Default)]
pub struct Translations {
    model: Arc<Model>,
    known: Mutex<HashMap<Request, String>>,
    stopped: Mutex<HashSet<u64>>,
}

fn locked<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Translations {
    pub fn stop(&self, id: u64) {
        locked(&self.stopped).insert(id);
    }

    fn is_wanted(&self, id: u64) -> bool {
        !locked(&self.stopped).contains(&id)
    }

    fn once(
        &self,
        request: Request,
        translate: impl FnOnce(&Request) -> Outcome<Option<String>>,
    ) -> Outcome<Option<String>> {
        if let Some(text) = locked(&self.known).get(&request) {
            return Ok(Some(text.clone()));
        }
        let Some(text) = translate(&request)? else { return Ok(None) };
        let mut known = locked(&self.known);
        if known.len() >= MOST_KNOWN {
            known.clear();
        }
        known.insert(request, text.clone());
        Ok(Some(text))
    }

    pub fn run(
        &self,
        id: u64,
        folder: &Path,
        passages: &[Passage],
        languages: &[Language],
        into: Language,
        tell: &dyn Fn(Told),
    ) -> Outcome<String> {
        let mut languages = languages.iter();
        let mut before: Option<Turn> = None;
        let text = joined(
            passages,
            &mut |words| {
                let from = languages.next().copied().unwrap_or(into);
                if !self.is_wanted(id) {
                    return Ok(None);
                }
                if from == into {
                    before = None;
                    return Ok(Some(words.to_string()));
                }
                let request = Request {
                    languages: (from, into),
                    before: before.as_ref().map_or_else(String::new, |turn| turn.source.clone()),
                    words: words.to_string(),
                };
                let text = self.once(request, |request| self.translate(id, folder, request, before.as_ref()))?;
                before = text
                    .clone()
                    .filter(|text| !text.is_empty())
                    .map(|translation| Turn { source: words.to_string(), translation });
                Ok(text)
            },
            &mut |text, share| tell(Told { text: text.to_string(), share }),
        );
        locked(&self.stopped).remove(&id);
        text.map_err(|error| error.to_string())?.ok_or_else(|| "cancelled".into())
    }

    fn translate(&self, id: u64, folder: &Path, request: &Request, before: Option<&Turn>) -> Outcome<Option<String>> {
        self.model.uses.fetch_add(1, Ordering::Relaxed);
        let mut loaded = locked(&self.model.translator);
        let translator = match &mut *loaded {
            Some(translator) => translator,
            empty => empty.insert(Translator::load(folder).map_err(|error| error.to_string())?),
        };
        translator
            .translate(&request.words, before, request.languages, &|| self.is_wanted(id))
            .map_err(|error| error.to_string())
    }

    pub fn unload_later(&self) {
        let model = self.model.clone();
        let uses = model.uses.load(Ordering::Relaxed);
        std::thread::spawn(move || {
            std::thread::sleep(KEPT_LOADED);
            let mut loaded = locked(&model.translator);
            if model.uses.load(Ordering::Relaxed) == uses {
                *loaded = None;
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ezvoice_engine::translation::passages::passages;
    use std::cell::RefCell;

    const NOWHERE: &str = "nowhere";

    fn request(source: &str, into: Language) -> Request {
        Request { languages: (Language::French, into), before: String::new(), words: source.into() }
    }

    fn known(translations: &Translations, source: &str, text: &str) {
        translations.once(request(source, Language::German), |_| Ok(Some(text.to_string()))).unwrap();
    }

    #[test]
    fn a_passage_is_translated_once_for_each_pair_of_languages() {
        let translations = Translations::default();
        known(&translations, "Oui.", "Ja.");
        let again = translations.once(request("Oui.", Language::German), |_| Err("asked twice".into()));
        assert_eq!(again.unwrap().unwrap(), "Ja.");
        assert!(translations.once(request("Oui.", Language::Dutch), |_| Err("asked".into())).is_err());
        assert_eq!(translations.once(request("Oui.", Language::Dutch), |_| Ok(None)), Ok(None));
        assert_eq!(locked(&translations.known).len(), 1);
    }

    #[test]
    fn a_passage_in_the_wanted_language_stays_and_the_text_comes_bit_by_bit() {
        let translations = Translations::default();
        known(&translations, "Oui.", "Ja.");
        let told = RefCell::new(String::new());
        let found = passages("# Oui.\n\nGuten Tag.", false);
        let languages = [Language::French, Language::German];
        let text = translations.run(1, Path::new(NOWHERE), &found, &languages, Language::German, &|news| {
            told.borrow_mut().push_str(&news.text)
        });
        assert_eq!(text.unwrap(), "# Ja.\n\nGuten Tag.");
        assert_eq!(told.into_inner(), "# Ja.\n\nGuten Tag.");
    }

    #[test]
    fn a_stop_only_reaches_its_own_translation() {
        let translations = Translations::default();
        known(&translations, "Oui.", "Ja.");
        let run = |id| {
            let found = passages("Oui.", false);
            translations.run(id, Path::new(NOWHERE), &found, &[Language::French], Language::German, &|_| {})
        };
        translations.stop(7);
        assert_eq!(run(6), Ok("Ja.".into()));
        assert_eq!(run(7), Err("cancelled".into()));
        assert_eq!(run(7), Ok("Ja.".into()));
    }

    #[test]
    fn a_missing_model_is_an_error() {
        let translations = Translations::default();
        let found = passages("Oui.", false);
        let text = translations.run(1, Path::new(NOWHERE), &found, &[Language::French], Language::German, &|_| {});
        assert!(text.is_err());
    }
}
