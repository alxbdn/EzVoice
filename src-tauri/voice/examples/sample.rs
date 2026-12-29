use ezvoice_engine::engine::Speaker;
use ezvoice_engine::language::Language;
use ezvoice_engine::pack::Pack;
use std::io::Write;

fn main() -> ezvoice_engine::Result<()> {
    let wanted = std::env::args().nth(1).ok_or("which voice?")?;
    let pack = Pack::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../voices"));
    let language = Language::ALL.into_iter().find(|language| language.voices().contains(&wanted.as_str()));
    let language = language.ok_or("unknown voice")?;
    let text = match language {
        Language::French => "Bonjour ! Voici ma voix. Je peux lire vos textes et vos PDF.",
        Language::English => "Hello! This is my voice. I can read your texts and your PDFs.",
    };
    Speaker::load(&pack, language)?.speak(&wanted, text, &mut |audio| {
        let bytes: Vec<u8> = audio.iter().flat_map(|sample| sample.to_le_bytes()).collect();
        std::io::stdout().write_all(&bytes).is_ok()
    })
}
