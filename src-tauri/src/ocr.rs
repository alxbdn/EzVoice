use serde::Serialize;
use windows::core::HSTRING;
use windows::Globalization::Language;
use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::DataWriter;

type Outcome<T> = Result<T, String>;

#[derive(Serialize)]
pub struct Word {
    text: String,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}

#[derive(Serialize)]
pub struct Line {
    text: String,
    words: Vec<Word>,
}

#[derive(Serialize)]
pub struct Page {
    text: String,
    lines: Vec<Line>,
    language: String,
}

#[derive(Serialize)]
pub struct Installed {
    tag: String,
    name: String,
}

pub fn keep_loaded() {
    static KEPT: std::sync::Once = std::sync::Once::new();
    KEPT.call_once(|| {
        let _ = unsafe { windows::Win32::System::Com::CoIncrementMTAUsage() };
    });
}

fn message(error: windows::core::Error) -> String {
    error.message()
}

pub fn languages() -> Outcome<Vec<Installed>> {
    keep_loaded();
    let list = OcrEngine::AvailableRecognizerLanguages().map_err(message)?;
    list.into_iter()
        .map(|language| {
            Ok(Installed {
                tag: language.LanguageTag().map_err(message)?.to_string(),
                name: language.DisplayName().map_err(message)?.to_string(),
            })
        })
        .collect()
}

pub fn read(picture: &[u8], language: &str) -> Outcome<Page> {
    keep_loaded();
    let engine = if language.is_empty() {
        OcrEngine::TryCreateFromUserProfileLanguages()
    } else {
        OcrEngine::TryCreateFromLanguage(&Language::CreateLanguage(&HSTRING::from(language)).map_err(message)?)
    }
    .map_err(|_| "no-ocr-language")?;

    let mut pixels = image::load_from_memory(picture).map_err(|error| error.to_string())?.to_rgba8();
    let (width, height) = pixels.dimensions();
    for pixel in pixels.pixels_mut() {
        pixel.0.swap(0, 2);
    }
    let writer = DataWriter::new().map_err(message)?;
    writer.WriteBytes(&pixels).map_err(message)?;
    let buffer = writer.DetachBuffer().map_err(message)?;
    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(&buffer, BitmapPixelFormat::Bgra8, width as i32, height as i32)
        .map_err(message)?;
    let found = engine.RecognizeAsync(&bitmap).and_then(|reading| reading.join()).map_err(message)?;

    let (width, height) = (width as f32, height as f32);
    let mut lines = Vec::new();
    for line in found.Lines().map_err(message)? {
        let mut words = Vec::new();
        for word in line.Words().map_err(message)? {
            let place = word.BoundingRect().map_err(message)?;
            words.push(Word {
                text: word.Text().map_err(message)?.to_string(),
                x: place.X / width,
                y: place.Y / height,
                w: place.Width / width,
                h: place.Height / height,
            });
        }
        lines.push(Line { text: line.Text().map_err(message)?.to_string(), words });
    }
    let text = lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>().join("\n");
    let language = engine.RecognizerLanguage().and_then(|used| used.LanguageTag()).map_err(message)?.to_string();
    Ok(Page { text, lines, language })
}
