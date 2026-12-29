use ezvoice_engine::language::Language;
use ezvoice_engine::translation::translator::{Translator, Turn};
use std::path::PathBuf;
use std::time::Instant;

fn main() -> ezvoice_engine::Result<()> {
    let mut arguments = std::env::args().skip(1);
    let folder = PathBuf::from(arguments.next().ok_or("which folder?")?);
    let from = arguments.next().and_then(|code| Language::from_code(&code)).ok_or("from which language?")?;
    let into = arguments.next().and_then(|code| Language::from_code(&code)).ok_or("into which language?")?;
    let text = std::fs::read_to_string(arguments.next().ok_or("which file?")?)?;
    xn::set_num_threads(std::env::var("THREADS").ok().and_then(|count| count.parse().ok()).unwrap_or(4));
    let start = Instant::now();
    let mut translator = Translator::load(&folder)?;
    eprintln!("loaded in {:.1} s", start.elapsed().as_secs_f32());
    let start = Instant::now();
    let mut before = None;
    for line in text.lines() {
        let translation = translator.translate(line, before.as_ref(), (from, into), &|| true)?.unwrap_or_default();
        println!("{line}\n    {translation}");
        before = (!translation.is_empty()).then(|| Turn { source: line.into(), translation });
    }
    let seconds = start.elapsed().as_secs_f32();
    eprintln!("{} characters in {seconds:.1} s, {:.0} characters per second", text.len(), text.len() as f32 / seconds);
    Ok(())
}
