pub mod capitals;
pub mod chat;
pub mod counting;
pub mod dictation;
pub mod engine;
pub mod europe;
pub mod guess;
pub mod language;
pub mod narrator;
pub mod numbers;
pub mod pack;
pub mod roman;
pub mod shorthand;
pub mod source;
pub mod text;
pub mod transcriber;
pub mod units;

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
