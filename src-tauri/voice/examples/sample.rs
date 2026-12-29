use ezvoice_engine::engine::Speaker;
use ezvoice_engine::language::Language;
use ezvoice_engine::pack::Pack;
use std::io::Write;

fn main() -> ezvoice_engine::Result<()> {
    let wanted = std::env::args().nth(1).ok_or("which voice?")?;
    let pack = Pack::new([concat!(env!("CARGO_MANIFEST_DIR"), "/../voices")]);
    let language = Language::ALL.into_iter().find(|language| language.voices().contains(&wanted.as_str()));
    let language = language.ok_or("unknown voice")?;
    let text = std::env::args().nth(2).unwrap_or_else(|| {
        language
            .pick([
                "Hello! This is my voice. I can read your texts and your PDFs.",
                "Bonjour ! Voici ma voix. Je peux lire vos textes et vos PDF.",
                "¡Hola! Esta es mi voz. Puedo leer tus textos y tus PDF.",
                "Hallo! Das ist meine Stimme. Ich kann deine Texte und deine PDFs lesen.",
                "Ciao! Questa è la mia voce. Posso leggere i tuoi testi e i tuoi PDF.",
                "Olá! Esta é a minha voz. Posso ler os seus textos e os seus PDFs.",
                "Hallo! Dit is mijn stem. Ik kan je teksten en je pdf's voorlezen.",
            ])
            .to_string()
    });
    let text = ezvoice_engine::chat::say(&text, language);
    Speaker::load(&pack, language)?.speak(&wanted, &text, &mut |audio| {
        let bytes: Vec<u8> = audio.iter().flat_map(|sample| sample.to_le_bytes()).collect();
        std::io::stdout().write_all(&bytes).is_ok()
    })
}
