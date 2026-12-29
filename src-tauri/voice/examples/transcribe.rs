use ezvoice_engine::dictation::{without_fillers, Pieces};
use ezvoice_engine::transcriber::{Transcriber, HEARD_RATE};
use std::io::Read;
use std::time::Instant;

fn main() -> ezvoice_engine::Result<()> {
    let start = Instant::now();
    let mut transcriber = Transcriber::load(concat!(env!("CARGO_MANIFEST_DIR"), "/../dictation"), 4)?;
    eprintln!("loaded in {:.1?}", start.elapsed());
    let mut bytes = Vec::new();
    std::io::stdin().read_to_end(&mut bytes)?;
    let sound: Vec<f32> = bytes.as_chunks().0.iter().map(|sample| f32::from_le_bytes(*sample)).collect();
    let start = Instant::now();
    let mut pieces = Pieces::default();
    let mut found: Vec<Vec<f32>> = sound.chunks(HEARD_RATE / 20).filter_map(|part| pieces.push(part)).collect();
    found.extend(pieces.finish());
    for piece in &found {
        println!("{}", without_fillers(&transcriber.transcribe(piece)?));
    }
    let seconds = sound.len() as f32 / HEARD_RATE as f32;
    eprintln!("{seconds:.1} s of sound in {} pieces, transcribed in {:.1?}", found.len(), start.elapsed());
    Ok(())
}
