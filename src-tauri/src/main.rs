#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod dictation;
mod download;
mod microphone;
mod mp3;
mod ocr;
mod stretch;
mod translation;

use dictation::{Dictations, Heard};
use download::{Downloads, Models, Offer};
use ezvoice_engine::engine::SAMPLE_RATE;
use ezvoice_engine::language::Language;
use ezvoice_engine::narrator::{
    extract, likely_seconds, lines_of_pages, lines_of_text, start_of, Extract, Line, Narrator, Voices,
};
use ezvoice_engine::pack::Pack;
use ezvoice_engine::source::decode;
use ezvoice_engine::transcriber::is_ready;
use ezvoice_engine::translation::passages::{opening, passages, Passage};
use ezvoice_engine::translation::translator;
use mp3::Encoder;
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use stretch::Stretch;
use tauri::ipc::{Channel, Response};
use tauri::{AppHandle, Manager, State};
use translation::{Told, Translation, Translations};

const MOST_THREADS: usize = 4;
const LARGEST_TEXT: u64 = 20 * 1024 * 1024;
const LARGEST_BOOK: u64 = 500 * 1024 * 1024;
const SPEEDS: std::ops::RangeInclusive<f32> = 0.5..=2.0;

type Outcome<T> = Result<T, String>;

#[derive(Default)]
struct Studio {
    narrator: Mutex<Option<Arc<Narrator>>>,
    cancelled: AtomicBool,
    previews: AtomicUsize,
    dictations: Dictations,
    translations: Translations,
    downloads: Downloads,
    made: Mutex<Vec<PathBuf>>,
}

#[derive(Deserialize)]
struct Words {
    text: String,
    pages: bool,
    language: Option<Language>,
    first: Language,
}

#[derive(Deserialize)]
struct Place {
    name: Option<String>,
    source: Option<PathBuf>,
    folder: Option<PathBuf>,
}

#[derive(Serialize)]
struct Destination {
    name: String,
    folder: PathBuf,
}

#[derive(Serialize)]
struct Proposal {
    extract: Extract,
    seconds: f32,
}

#[derive(Deserialize)]
struct Job {
    words: Words,
    #[serde(flatten)]
    place: Place,
    voices: Voices,
    speed: f32,
}

#[derive(Deserialize)]
struct Preview {
    lines: Vec<Line>,
    voices: Voices,
    speed: f32,
}

#[derive(Serialize)]
struct Made {
    path: PathBuf,
    name: String,
    seconds: f32,
}

fn has_ending(path: &Path, endings: &[&str]) -> bool {
    path.extension().is_some_and(|end| endings.iter().any(|known| end.eq_ignore_ascii_case(known)))
}

fn read_file(path: &Path, endings: &[&str], largest: u64) -> Outcome<Vec<u8>> {
    if !has_ending(path, endings) {
        return Err("unknown-file".into());
    }
    let mut content = Vec::new();
    let file = File::open(path).map_err(|_| "cannot-read")?;
    if file.metadata().map_err(|_| "cannot-read")?.len() > largest {
        return Err("too-large".into());
    }
    file.take(largest + 1).read_to_end(&mut content).map_err(|_| "cannot-read")?;
    if content.len() as u64 > largest {
        return Err("too-large".into());
    }
    Ok(content)
}

#[tauri::command]
fn files_given() -> Vec<PathBuf> {
    std::env::args_os().skip(1).map(PathBuf::from).filter(|path| path.is_file()).collect()
}

#[tauri::command(async)]
fn read_text(path: PathBuf) -> Outcome<String> {
    decode(&read_file(&path, &["txt", "md"], LARGEST_TEXT)?).ok_or_else(|| "unknown-file".into())
}

#[tauri::command(async)]
fn read_book(path: PathBuf) -> Outcome<Response> {
    read_file(&path, &["pdf", "epub"], LARGEST_BOOK).map(Response::new)
}

#[tauri::command(async)]
fn ocr_languages() -> Outcome<Vec<ocr::Installed>> {
    ocr::languages()
}

#[tauri::command(async)]
fn ocr_image(data: String, language: String) -> Outcome<ocr::Page> {
    use base64::Engine;
    let encoded = data.split_once(',').map_or(data.as_str(), |(_, encoded)| encoded);
    let picture = base64::engine::general_purpose::STANDARD.decode(encoded).map_err(|error| error.to_string())?;
    ocr::read(&picture, &language)
}

fn models(app: &AppHandle) -> Outcome<Models> {
    let shipped = app.path().resource_dir().map_err(|error| error.to_string())?;
    if let Some(folder) = trial_folder() {
        let list = std::fs::read_to_string(folder.join("downloads.json")).ok();
        let shipped = if list.is_some() { folder.join("shipped") } else { shipped };
        return Models::new(list.as_deref(), folder.join("models"), shipped);
    }
    let added = app.path().app_local_data_dir().map_err(|error| error.to_string())?.join("models");
    Models::new(None, added, shipped)
}

#[tauri::command(async)]
fn downloads(app: AppHandle) -> Outcome<Vec<Offer>> {
    Ok(models(&app)?.offers())
}

#[tauri::command(async)]
fn download(app: AppHandle, studio: State<Studio>, id: u64, name: String, progress: Channel<f32>) -> Outcome<()> {
    let told = AtomicUsize::new(0);
    studio.downloads.run(id, &models(&app)?, &name, &|share| {
        let percent = (share * 100.0) as usize;
        if told.swap(percent, Ordering::Relaxed) != percent {
            let _ = progress.send(share);
        }
    })?;
    if download::is_language(&name) {
        *studio.narrator.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
    Ok(())
}

#[tauri::command(async)]
fn stop_download(studio: State<Studio>, id: u64) {
    studio.downloads.stop(id);
}

fn pack(app: &AppHandle) -> Outcome<Pack> {
    Ok(Pack::new(models(app)?.voices()))
}

#[tauri::command(async)]
fn languages(app: AppHandle) -> Outcome<Vec<Language>> {
    Ok(pack(&app)?.languages())
}

fn place_for(app: &AppHandle, place: &Place, text: &str) -> Outcome<PathBuf> {
    let source = place.source.as_deref();
    let name = place
        .name
        .as_deref()
        .and_then(mp3::chosen_name)
        .or_else(|| source?.file_stem().map(|stem| stem.to_string_lossy().into()))
        .unwrap_or_else(|| mp3::name_from(text));
    if let Some(folder) = &place.folder {
        if !folder.is_absolute() || !folder.is_dir() {
            return Err("no-folder".into());
        }
        return Ok(mp3::free_place(folder, &name));
    }
    if let Some(folder) = source.and_then(Path::parent) {
        return Ok(mp3::free_place(folder, &name));
    }
    let folder = app.path().audio_dir().map_err(|_| "cannot-write")?.join("EzVoice");
    std::fs::create_dir_all(&folder).map_err(|_| "cannot-write")?;
    Ok(mp3::free_place(&folder, &name))
}

#[tauri::command(async)]
fn destination(app: AppHandle, place: Place, text: String) -> Outcome<Destination> {
    let path = place_for(&app, &place, &text)?;
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    Ok(Destination { name, folder: path.parent().unwrap_or(&path).to_path_buf() })
}

fn narrator(app: &AppHandle, studio: &Studio) -> Outcome<Arc<Narrator>> {
    let mut narrator = studio.narrator.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(narrator) = &*narrator {
        return Ok(narrator.clone());
    }
    let pack = pack(app)?;
    if pack.languages().is_empty() {
        return Err("no-voices".into());
    }
    Ok(narrator.insert(Arc::new(Narrator::new(pack))).clone())
}

fn texts_of(words: &Words) -> Outcome<Vec<String>> {
    let texts = if words.pages { lines_of_pages(&words.text) } else { lines_of_text(&words.text) };
    if texts.is_empty() {
        return Err("no-text".into());
    }
    Ok(texts)
}

fn allowed(speed: f32) -> f32 {
    speed.clamp(*SPEEDS.start(), *SPEEDS.end())
}

#[tauri::command(async)]
fn propose(app: AppHandle, studio: State<Studio>, words: Words) -> Outcome<Proposal> {
    let texts = texts_of(&words)?;
    let start = start_of(&texts);
    let mut extract = extract(&narrator(&app, &studio)?.lines(start.clone(), words.language, words.first));
    extract.whole &= start == texts;
    Ok(Proposal { extract, seconds: likely_seconds(&texts) })
}

fn sound_bytes(samples: &[f32]) -> Response {
    Response::new(samples.iter().flat_map(|sample| sample.to_le_bytes()).collect::<Vec<u8>>())
}

#[tauri::command(async)]
fn preview(app: AppHandle, studio: State<Studio>, preview: Preview, sound: Channel<Response>) -> Outcome<usize> {
    let ticket = studio.previews.fetch_add(1, Ordering::Relaxed) + 1;
    let narrator = narrator(&app, &studio)?;
    let mut stretch = Stretch::new(allowed(preview.speed));
    let mut sent = 0;
    let mut send = |samples: Vec<f32>| {
        if samples.is_empty() {
            return true;
        }
        sent += 1;
        sound.send(sound_bytes(&samples)).is_ok()
    };
    narrator
        .read(&preview.lines, &preview.voices, &mut |audio, _| {
            studio.previews.load(Ordering::Relaxed) == ticket && send(stretch.push(audio))
        })
        .map_err(|error| error.to_string())?;
    send(stretch.finish());
    Ok(sent)
}

#[tauri::command]
fn stop_preview(studio: State<Studio>) {
    studio.previews.fetch_add(1, Ordering::Relaxed);
}

#[tauri::command(async)]
fn make_mp3(app: AppHandle, studio: State<Studio>, job: Job, progress: Channel<f32>) -> Outcome<Made> {
    studio.cancelled.store(false, Ordering::Relaxed);
    let narrator = narrator(&app, &studio)?;
    let lines = narrator.lines(texts_of(&job.words)?, job.words.language, job.words.first);
    let speed = allowed(job.speed);
    let mut encoder = Encoder::start(place_for(&app, &job.place, &job.words.text)?, speed, SAMPLE_RATE)?;
    let (mut samples, mut writable) = (0, true);
    narrator
        .read(&lines, &job.voices, &mut |audio, share| {
            samples += audio.len();
            writable = encoder.write(audio);
            let _ = progress.send(share);
            writable && !studio.cancelled.load(Ordering::Relaxed)
        })
        .map_err(|error| error.to_string())?;
    if studio.cancelled.load(Ordering::Relaxed) {
        return Err("cancelled".into());
    }
    if !writable {
        return Err("cannot-write".into());
    }
    if samples == 0 {
        return Err("no-text".into());
    }
    let path = encoder.finish()?;
    studio.made.lock().unwrap_or_else(PoisonError::into_inner).push(path.clone());
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    Ok(Made { path, name, seconds: samples as f32 / SAMPLE_RATE as f32 / speed })
}

#[tauri::command]
fn cancel_mp3(studio: State<Studio>) {
    studio.cancelled.store(true, Ordering::Relaxed);
}

fn dictation_folder(app: &AppHandle) -> Outcome<PathBuf> {
    Ok(models(app)?.folder("dictation", is_ready))
}

#[tauri::command(async)]
fn can_dictate(app: AppHandle) -> Outcome<bool> {
    Ok(is_ready(&dictation_folder(&app)?))
}

#[tauri::command(async)]
fn dictate(app: AppHandle, studio: State<Studio>, id: u64, heard: Channel<Heard>) -> Outcome<()> {
    let threads = threads();
    studio.dictations.run(id, &dictation_folder(&app)?, threads, &|news| {
        let _ = heard.send(news);
    })
}

#[tauri::command]
fn stop_dictation(studio: State<Studio>, id: u64, forget: bool) {
    studio.dictations.stop(id, forget);
}

fn translation_folder(app: &AppHandle) -> Outcome<PathBuf> {
    Ok(models(app)?.folder("translation", translator::is_ready))
}

#[tauri::command(async)]
fn can_translate(app: AppHandle) -> Outcome<bool> {
    Ok(translator::is_ready(&translation_folder(&app)?))
}

#[tauri::command(async)]
fn translate(
    app: AppHandle,
    studio: State<Studio>,
    id: u64,
    words: Words,
    into: Language,
    whole: bool,
    told: Channel<Told>,
) -> Outcome<Translation> {
    let all = passages(&words.text, words.pages);
    let wanted = if whole { &all } else { opening(&all) };
    let texts = wanted.iter().filter_map(Passage::words).map(String::from).collect();
    let lines = narrator(&app, &studio)?.lines(texts, words.language, words.first);
    let languages: Vec<_> = lines.iter().map(|line| line.language).collect();
    let folder = translation_folder(&app)?;
    let text = studio.translations.run(id, &folder, wanted, &languages, into, &|news| {
        let _ = told.send(news);
    });
    studio.translations.unload_later();
    Ok(Translation { text: text?, whole: wanted.len() == all.len() })
}

#[tauri::command]
fn stop_translation(studio: State<Studio>, id: u64) {
    studio.translations.stop(id);
}

fn explorer(studio: &Studio, path: &Path, option: &str) -> Outcome<()> {
    let made = studio.made.lock().unwrap_or_else(PoisonError::into_inner).iter().any(|known| known == path);
    if !made || !path.is_file() {
        return Err("cannot-read".into());
    }
    std::process::Command::new("explorer.exe")
        .raw_arg(format!("{option}\"{}\"", path.display()))
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[tauri::command(async)]
fn listen(studio: State<Studio>, path: PathBuf) -> Outcome<()> {
    explorer(&studio, &path, "")
}

#[tauri::command(async)]
fn show_in_folder(studio: State<Studio>, path: PathBuf) -> Outcome<()> {
    explorer(&studio, &path, "/select,")
}

fn threads() -> usize {
    std::thread::available_parallelism().map_or(1, |count| count.get()).min(MOST_THREADS)
}

fn stays_inside(url: &tauri::Url) -> bool {
    url.host_str() == Some("tauri.localhost")
        || tauri::is_dev() && url.port() == Some(5183) && url.host_str() == Some("localhost")
}

fn border<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("border").on_navigation(|_, url| stays_inside(url)).build()
}

#[cfg(debug_assertions)]
fn browser_arguments() -> Option<String> {
    std::env::var("EZVOICE_BROWSER_ARGUMENTS").ok()
}

#[cfg(not(debug_assertions))]
fn browser_arguments() -> Option<String> {
    None
}

#[cfg(debug_assertions)]
fn trial_folder() -> Option<PathBuf> {
    std::env::var_os("EZVOICE_DOWNLOADS").map(PathBuf::from)
}

#[cfg(not(debug_assertions))]
fn trial_folder() -> Option<PathBuf> {
    None
}

fn text_scale() -> f64 {
    windows::UI::ViewManagement::UISettings::new().and_then(|settings| settings.TextScaleFactor()).unwrap_or(1.0)
}

fn main() {
    let mut context = tauri::generate_context!();
    for window in &mut context.config_mut().app.windows {
        window.width *= text_scale();
        window.height *= text_scale();
        window.additional_browser_args = browser_arguments();
    }
    xn::set_num_threads(threads());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(border())
        .manage(Studio::default())
        .invoke_handler(tauri::generate_handler![
            files_given,
            downloads,
            download,
            stop_download,
            languages,
            read_text,
            read_book,
            ocr_languages,
            ocr_image,
            destination,
            propose,
            preview,
            stop_preview,
            make_mp3,
            cancel_mp3,
            can_dictate,
            dictate,
            stop_dictation,
            can_translate,
            translate,
            stop_translation,
            listen,
            show_in_folder
        ])
        .run(context)
        .expect("EzVoice cannot start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_never_leaves_the_app() {
        let stays = |url: &str| stays_inside(&url.parse().unwrap());
        assert!(stays("http://tauri.localhost/index.html"));
        for url in [
            "https://example.com",
            "https://tauri.localhost.example.com",
            "file:///C:/a.html",
            "data:text/html,a",
            "http://localhost:80",
        ] {
            assert!(!stays(url), "{url}");
        }
    }

    #[test]
    fn a_file_is_read_up_to_its_limit() {
        let path = std::env::temp_dir().join(format!("ezvoice-limit-{}.txt", std::process::id()));
        std::fs::write(&path, "12345").unwrap();
        assert_eq!(read_file(&path, &["txt"], 5).unwrap(), b"12345");
        assert_eq!(read_file(&path, &["txt"], 4).unwrap_err(), "too-large");
        assert_eq!(read_file(&path, &["pdf"], 5).unwrap_err(), "unknown-file");
        std::fs::remove_file(path).unwrap();
    }
}
