use crate::language::Language;
use crate::Result;
use ptts::flow_lm::FlowLMConfig;
use ptts::transformer::{LayerAttentionState, StreamingMHAState, StreamingTransformerState};
use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use xn::nn::VB;
use xn::{CpuDevice, Tensor, CPU};

pub fn weights_file(language: Language) -> String {
    format!("{}/weights", language.code())
}

pub fn tokenizer_file(language: Language) -> String {
    format!("{}/tokenizer.json", language.code())
}

pub fn voice_file(language: Language, voice: &str) -> String {
    format!("{}/{voice}.voice", language.code())
}

pub fn files(language: Language) -> Vec<String> {
    let voices = language.voices().iter().map(|voice| voice_file(language, voice));
    [weights_file(language), tokenizer_file(language)].into_iter().chain(voices).collect()
}

fn open(path: &Path) -> Result<File> {
    File::open(path).map_err(|e| format!("cannot open {}: {e}", path.display()).into())
}

pub struct Pack {
    folders: Vec<PathBuf>,
}

impl Pack {
    pub fn new(folders: impl IntoIterator<Item = impl Into<PathBuf>>) -> Self {
        Self { folders: folders.into_iter().map(Into::into).collect() }
    }

    fn folder(&self, language: Language) -> Option<&Path> {
        let ready = |folder: &&PathBuf| files(language).iter().all(|name| folder.join(name).is_file());
        self.folders.iter().find(ready).map(PathBuf::as_path)
    }

    fn path(&self, language: Language, name: String) -> Result<PathBuf> {
        let folder = self.folder(language).ok_or_else(|| format!("the files of {} are missing", language.code()))?;
        Ok(folder.join(name))
    }

    pub fn languages(&self) -> Vec<Language> {
        Language::ALL.into_iter().filter(|language| self.folder(*language).is_some()).collect()
    }

    pub fn tokenizer(&self, language: Language) -> Result<ptts::tok::Tok> {
        Ok(ptts::tok::Tok::open(&self.path(language, tokenizer_file(language))?)?)
    }

    pub fn weights(&self, language: Language) -> Result<VB<CpuDevice>> {
        let file = open(&self.path(language, weights_file(language))?)?;
        Ok(VB::load_gguf(BufReader::new(file), CPU)?)
    }

    pub fn voice(
        &self,
        language: Language,
        voice: &str,
        config: &FlowLMConfig,
    ) -> Result<StreamingTransformerState<f32, CpuDevice>> {
        if !language.voices().contains(&voice) {
            return Err(format!("no voice {voice} for {}", language.code()).into());
        }
        let path = self.path(language, voice_file(language, voice))?;
        let tensors = VB::load(&[&path], CPU)?;
        let stored_heads = config.num_kv_heads.unwrap_or(config.num_heads);
        let copies = config.num_heads / stored_heads;
        let width = config.attn_dim.unwrap_or(config.d_model) / config.num_heads;
        let layer_states = (0..config.num_layers)
            .map(|layer| {
                let read = |part: &str| -> Result<(Tensor<f32, CpuDevice>, usize)> {
                    let name = format!("{layer}.{part}");
                    let shape = tensors.shape(&name).ok_or_else(|| format!("{} has no {name}", path.display()))?;
                    let frames = shape.dims().get(1).copied().unwrap_or(0);
                    let stored: Tensor<f32, CpuDevice> = tensors.tensor(&name, (1, frames, stored_heads, width))?;
                    let head_per_query = stored
                        .reshape((1, frames, stored_heads, 1, width))?
                        .broadcast_as((1, frames, stored_heads, copies, width))?
                        .contiguous()?
                        .reshape((1, frames, config.num_heads, width))?;
                    Ok((head_per_query, frames))
                };
                let ((k_cache, current_end), (v_cache, _)) = (read("k")?, read("v")?);
                Ok(LayerAttentionState::FlowLm(StreamingMHAState { k_cache, v_cache, current_end, ring: None }))
            })
            .collect::<Result<Vec<_>>>()?;
        Ok(StreamingTransformerState { layer_states })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_language_is_ready_when_all_its_files_are_there() {
        let folder = std::env::temp_dir().join(format!("ezvoice-pack-{}", std::process::id()));
        let pack = Pack::new([&folder.join("empty"), &folder]);
        assert!(pack.languages().is_empty());
        std::fs::create_dir_all(folder.join("fr")).unwrap();
        for name in files(Language::French) {
            assert!(pack.languages().is_empty());
            std::fs::write(folder.join(name), "").unwrap();
        }
        assert_eq!(pack.languages(), [Language::French]);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
