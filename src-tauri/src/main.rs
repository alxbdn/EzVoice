#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod mp3;
mod ocr;
mod stretch;

use ezvoice_engine::engine::SAMPLE_RATE;
use ezvoice_engine::language::Language;
use ezvoice_engine::narrator::{lines_of_pages, lines_of_text, Narrator, Voices};
use ezvoice_engine::pack::Pack;
use ezvoice_engine::source::decode;
use mp3::Encoder;
use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use tauri::ipc::{Channel, Response};
use tauri::{AppHandle, Manager, State};

const MOST_THREADS: usize = 4;
const SPEEDS: std::ops::RangeInclusive<f32> = 0.5..=2.0;

type Outcome<T> = Result<T, String>;

#[derive(Default)]
struct Studio {
    narrator: Mutex<Option<Narrator>>,
    cancelled: AtomicBool,
    made: Mutex<Vec<PathBuf>>,
}

#[derive(Deserialize)]
struct Job {
    text: String,
    source: Option<PathBuf>,
    pages: bool,
    language: Option<Language>,
    first: Language,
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

fn read_file(path: &Path, endings: &[&str]) -> Outcome<Vec<u8>> {
    if !has_ending(path, endings) {
        return Err("unknown-file".into());
    }
    std::fs::read(path).map_err(|_| "cannot-read".into())
}

#[tauri::command]
fn files_given() -> Vec<PathBuf> {
    std::env::args_os().skip(1).map(PathBuf::from).filter(|path| path.is_file()).collect()
}

#[tauri::command(async)]
fn read_text(path: PathBuf) -> Outcome<String> {
    decode(&read_file(&path, &["txt", "md"])?).ok_or_else(|| "unknown-file".into())
}

#[tauri::command(async)]
fn read_book(path: PathBuf) -> Outcome<Response> {
    read_file(&path, &["pdf", "epub"]).map(Response::new)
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

fn pack(app: &AppHandle) -> Outcome<Pack> {
    let folder = app.path().resource_dir().map_err(|error| error.to_string())?.join("voices");
    Ok(Pack::new(folder))
}

#[tauri::command(async)]
fn languages(app: AppHandle) -> Outcome<Vec<Language>> {
    Ok(pack(&app)?.languages())
}

fn place_for(app: &AppHandle, job: &Job) -> Outcome<PathBuf> {
    if let Some((folder, name)) = job.source.as_deref().and_then(|file| Some((file.parent()?, file.file_stem()?))) {
        return Ok(mp3::free_place(folder, &name.to_string_lossy()));
    }
    let folder = app.path().audio_dir().map_err(|_| "cannot-write")?.join("EzVoice");
    std::fs::create_dir_all(&folder).map_err(|_| "cannot-write")?;
    Ok(mp3::free_place(&folder, &mp3::name_from(&job.text)))
}

#[tauri::command(async)]
fn make_mp3(app: AppHandle, studio: State<Studio>, job: Job, progress: Channel<f32>) -> Outcome<Made> {
    let mut narrator = studio.narrator.lock().unwrap_or_else(PoisonError::into_inner);
    studio.cancelled.store(false, Ordering::Relaxed);
    let lines = if job.pages { lines_of_pages(&job.text) } else { lines_of_text(&job.text) };
    if lines.is_empty() {
        return Err("no-text".into());
    }
    let narrator = match &mut *narrator {
        Some(narrator) => narrator,
        empty => {
            let pack = pack(&app)?;
            if pack.languages().is_empty() {
                return Err("no-voices".into());
            }
            empty.insert(Narrator::new(pack))
        }
    };
    let speed = job.speed.clamp(*SPEEDS.start(), *SPEEDS.end());
    let mut encoder = Encoder::start(place_for(&app, &job)?, speed, SAMPLE_RATE)?;
    let (mut samples, mut writable) = (0, true);
    narrator
        .read(&lines, job.language, job.first, &job.voices, &mut |audio, share| {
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

fn main() {
    xn::set_num_threads(std::thread::available_parallelism().map_or(1, |count| count.get()).min(MOST_THREADS));
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Studio::default())
        .invoke_handler(tauri::generate_handler![
            files_given,
            languages,
            read_text,
            read_book,
            ocr_languages,
            ocr_image,
            make_mp3,
            cancel_mp3,
            listen,
            show_in_folder
        ])
        .run(tauri::generate_context!())
        .expect("EzVoice cannot start");
}
