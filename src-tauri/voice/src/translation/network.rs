use crate::Result;
use std::fs::File;
use std::io::{BufReader, Read, Seek};
use std::path::Path;
use xn::nn::RmsNorm;
use xn::quantized::ggml_file::qtensor_from_ggml;
use xn::quantized::gguf_file::Content;
use xn::quantized::{QLinear, QTensor};
use xn::{CpuDevice, ModuleT, Tensor, TensorView, CPU};

type Numbers = Tensor<f32, CpuDevice>;

const KIND: &str = "hunyuan-dense";

#[derive(Clone, Copy, Debug, PartialEq)]
struct Shape {
    layers: usize,
    width: usize,
    heads: usize,
    stored_heads: usize,
    head_width: usize,
    epsilon: f32,
    rope_base: f32,
}

impl Shape {
    fn read(content: &Content) -> Result<Self> {
        let value = |name: &str| {
            let key = format!("{KIND}.{name}");
            content.metadata.get(&key).ok_or_else(|| format!("the translation model has no {key}"))
        };
        let count = |name: &str| -> Result<usize> { Ok(value(name)?.to_u32()? as usize) };
        Ok(Self {
            layers: count("block_count")?,
            width: count("embedding_length")?,
            heads: count("attention.head_count")?,
            stored_heads: count("attention.head_count_kv")?,
            head_width: count("attention.key_length")?,
            epsilon: value("attention.layer_norm_rms_epsilon")?.to_f32()?,
            rope_base: value("rope.freq_base")?.to_f32()?,
        })
    }
}

struct Layer {
    before_attention: RmsNorm<f32, CpuDevice>,
    query: QLinear,
    key: QLinear,
    value: QLinear,
    query_norm: RmsNorm<f32, CpuDevice>,
    key_norm: RmsNorm<f32, CpuDevice>,
    joined: QLinear,
    before_mix: RmsNorm<f32, CpuDevice>,
    gate: QLinear,
    up: QLinear,
    down: QLinear,
}

pub struct Memory {
    layers: Vec<(Numbers, Numbers)>,
    turns: (Numbers, Numbers),
    room: usize,
    used: usize,
}

impl Memory {
    pub fn used(&self) -> usize {
        self.used
    }

    pub fn room(&self) -> usize {
        self.room
    }

    pub fn back_to(&mut self, used: usize) {
        self.used = self.used.min(used);
    }
}

pub struct Network {
    shape: Shape,
    words: QTensor,
    layers: Vec<Layer>,
    last_norm: RmsNorm<f32, CpuDevice>,
}

impl Network {
    pub fn load(path: &Path) -> Result<Self> {
        let file = File::open(path).map_err(|error| format!("cannot open {}: {error}", path.display()))?;
        Self::read(&mut BufReader::new(file))
    }

    fn read<R: Read + Seek>(reader: &mut R) -> Result<Self> {
        let content = Content::read(reader)?;
        let shape = Shape::read(&content)?;
        let layers = (0..shape.layers)
            .map(|layer| {
                let mut weight = |part: &str| content.tensor(reader, &format!("blk.{layer}.{part}.weight"));
                let norm = |weight: QTensor| -> xn::Result<_> { Ok(RmsNorm::new(weight.to_tensor()?, shape.epsilon)) };
                Ok(Layer {
                    before_attention: norm(weight("attn_norm")?)?,
                    query: QLinear::new(weight("attn_q")?),
                    key: QLinear::new(weight("attn_k")?),
                    value: QLinear::new(weight("attn_v")?),
                    query_norm: norm(weight("attn_q_norm")?)?,
                    key_norm: norm(weight("attn_k_norm")?)?,
                    joined: QLinear::new(weight("attn_output")?),
                    before_mix: norm(weight("ffn_norm")?)?,
                    gate: QLinear::new(weight("ffn_gate")?),
                    up: QLinear::new(weight("ffn_up")?),
                    down: QLinear::new(weight("ffn_down")?),
                })
            })
            .collect::<xn::Result<Vec<_>>>()?;
        let last_norm = RmsNorm::new(content.tensor(reader, "output_norm.weight")?.to_tensor()?, shape.epsilon);
        Ok(Self { shape, words: content.tensor(reader, "token_embd.weight")?, layers, last_norm })
    }

    pub fn memory(&self, room: usize) -> Result<Memory> {
        let Shape { stored_heads, head_width, rope_base, .. } = self.shape;
        let empty = || Tensor::zeros((1, stored_heads, room, head_width), &CPU);
        let layers = self.layers.iter().map(|_| Ok((empty()?, empty()?))).collect::<xn::Result<_>>()?;
        let turns = xn::models::llama::precompute_freqs_cis(head_width, room, rope_base, &CPU)?;
        Ok(Memory { layers, turns, room, used: 0 })
    }

    pub fn read_tokens(&self, tokens: &[u32], memory: &mut Memory) -> Result<Vec<f32>> {
        if tokens.is_empty() || memory.used + tokens.len() > memory.room {
            return Err("the text is too long for one translation".into());
        }
        let mut state = self.vectors(tokens)?;
        for (layer, stored) in self.layers.iter().zip(&memory.layers) {
            let seen = self.attention(layer, &layer.before_attention.forward(&state)?, stored, memory)?;
            state = state.add(&seen)?;
            let input = layer.before_mix.forward(&state)?;
            let gate = layer.gate.forward(&input)?.silu()?;
            state = state.add(&layer.down.forward(&gate.mul(&layer.up.forward(&input)?)?)?)?;
        }
        memory.used += tokens.len();
        let last = state.narrow(1, tokens.len() - 1..)?.contiguous()?;
        self.scores(&self.last_norm.forward(&last)?)
    }

    fn vectors(&self, tokens: &[u32]) -> Result<Numbers> {
        let count = self.words.shape().dims()[0];
        let bytes = self.words.data()?;
        let row = bytes.len() / count;
        let mut vectors = Vec::with_capacity(tokens.len() * self.shape.width);
        for &token in tokens {
            let start = token as usize * row;
            let word = bytes.get(start..start + row).ok_or("a token is not in the translation model")?;
            vectors.extend(qtensor_from_ggml(self.words.dtype(), word, vec![1, self.shape.width])?.dequantize()?);
        }
        Ok(Tensor::from_vec(vectors, (1, tokens.len(), self.shape.width), &CPU)?)
    }

    fn scores(&self, last: &Numbers) -> Result<Vec<f32>> {
        let count = self.words.shape().dims()[0];
        let mut scores = vec![0.0; count];
        self.words.matmul_t((1, self.shape.width, count), &last.storage()?, &mut scores)?;
        Ok(scores)
    }

    fn attention(
        &self,
        layer: &Layer,
        input: &Numbers,
        (keys, values): &(Numbers, Numbers),
        memory: &Memory,
    ) -> Result<Numbers> {
        let Shape { heads, stored_heads, head_width, .. } = self.shape;
        let (_, length, _) = input.dims3()?;
        let (start, end) = (memory.used, memory.used + length);
        let (cos, sin) = &memory.turns;
        let split =
            |all: Numbers, heads: usize| all.reshape((1, length, heads, head_width))?.transpose(1, 2)?.contiguous();
        let query = layer.query_norm.forward(&split(layer.query.forward(input)?, heads)?)?.rope(cos, sin, start)?;
        let key = layer.key_norm.forward(&split(layer.key.forward(input)?, stored_heads)?)?.rope(cos, sin, start)?;
        keys.slice_assign(&key, 2, start)?;
        values.slice_assign(&split(layer.value.forward(input)?, stored_heads)?, 2, start)?;
        let keys = TensorView::from(keys).narrow(2, ..end)?.contiguous()?;
        let values = TensorView::from(values).narrow(2, ..end)?.contiguous()?;
        let grouped = query.reshape((1, stored_heads, heads / stored_heads * length, head_width))?;
        let scores = grouped.matmul_t(&keys)?.scale(1.0 / (head_width as f32).sqrt())?;
        let shares = scores.reshape((heads, length, end))?.apply_causality_mask(start)?.softmax()?;
        let seen = shares.reshape((1, stored_heads, heads / stored_heads * length, end))?.matmul(&values)?;
        let seen = seen.reshape((1, heads, length, head_width))?.transpose(1, 2)?.contiguous()?;
        Ok(layer.joined.forward(&seen.reshape((1, length, heads * head_width))?)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    use xn::quantized::gguf_file::{write, Value};
    use xn::quantized::GgmlDType;
    use xn::Shape as Sizes;

    const WORDS: usize = 32;
    const WIDTH: usize = 32;
    const HEADS: usize = 4;
    const STORED_HEADS: usize = 2;
    const HEAD_WIDTH: usize = 16;
    const MIX: usize = 64;

    fn small_model() -> Vec<u8> {
        let count = |value: usize| Value::U32(value as u32);
        let values = [
            ("block_count", count(2)),
            ("embedding_length", count(WIDTH)),
            ("attention.head_count", count(HEADS)),
            ("attention.head_count_kv", count(STORED_HEADS)),
            ("attention.key_length", count(HEAD_WIDTH)),
            ("attention.layer_norm_rms_epsilon", Value::F32(1e-5)),
            ("rope.freq_base", Value::F32(10_000.0)),
        ]
        .map(|(name, value)| (format!("{KIND}.{name}"), value));
        let mut seed = 1u32;
        let mut weight = |rows: usize, columns: usize, kind: GgmlDType| {
            let numbers: Vec<f32> = (0..rows * columns)
                .map(|_| {
                    seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    (seed >> 16) as f32 / 65_536.0 - 0.5
                })
                .collect();
            let sizes = if rows == 1 { Sizes::from(columns) } else { Sizes::from((rows, columns)) };
            QTensor::quantize_f32(&numbers, &sizes, kind).unwrap()
        };
        let mut weights = vec![
            ("token_embd.weight".to_string(), weight(WORDS, WIDTH, GgmlDType::Q8_0)),
            ("output_norm.weight".to_string(), weight(1, WIDTH, GgmlDType::F32)),
        ];
        for layer in 0..2 {
            for (part, rows, columns) in [
                ("attn_norm", 1, WIDTH),
                ("attn_q", HEADS * HEAD_WIDTH, WIDTH),
                ("attn_k", STORED_HEADS * HEAD_WIDTH, WIDTH),
                ("attn_v", STORED_HEADS * HEAD_WIDTH, WIDTH),
                ("attn_q_norm", 1, HEAD_WIDTH),
                ("attn_k_norm", 1, HEAD_WIDTH),
                ("attn_output", WIDTH, HEADS * HEAD_WIDTH),
                ("ffn_norm", 1, WIDTH),
                ("ffn_gate", MIX, WIDTH),
                ("ffn_up", MIX, WIDTH),
                ("ffn_down", WIDTH, MIX),
            ] {
                let kind = if rows == 1 { GgmlDType::F32 } else { GgmlDType::Q8_0 };
                weights.push((format!("blk.{layer}.{part}.weight"), weight(rows, columns, kind)));
            }
        }
        let mut file = Cursor::new(Vec::new());
        let values: Vec<_> = values.iter().map(|(name, value)| (name.as_str(), value)).collect();
        let weights: Vec<_> = weights.iter().map(|(name, weight)| (name.as_str(), weight)).collect();
        write(&mut file, &values, &weights).unwrap();
        file.into_inner()
    }

    fn assert_close(one: &[f32], other: &[f32]) {
        assert_eq!(one.len(), WORDS);
        assert!(one.iter().zip(other).all(|(one, other)| (one - other).abs() < 1e-3), "{one:?}\n{other:?}");
    }

    #[test]
    fn words_read_one_by_one_or_together_give_the_same_scores() {
        let network = Network::read(&mut Cursor::new(small_model())).unwrap();
        let tokens = [3, 14, 15, 9, 2, 6];
        let together = network.read_tokens(&tokens, &mut network.memory(16).unwrap()).unwrap();
        let mut memory = network.memory(16).unwrap();
        let one_by_one = tokens.map(|token| network.read_tokens(&[token], &mut memory).unwrap());
        assert_close(&together, one_by_one.last().unwrap());
        memory.back_to(2);
        network.read_tokens(&[30, 31], &mut memory).unwrap();
        memory.back_to(2);
        assert_close(&together, &network.read_tokens(&tokens[2..], &mut memory).unwrap());
        let swapped = network.read_tokens(&[14, 3, 15, 9, 2, 6], &mut network.memory(16).unwrap()).unwrap();
        assert!(together.iter().zip(&swapped).any(|(one, other)| (one - other).abs() > 1e-3));
    }

    #[test]
    fn too_many_words_and_unknown_words_are_errors() {
        let network = Network::read(&mut Cursor::new(small_model())).unwrap();
        let mut memory = network.memory(4).unwrap();
        assert!(network.read_tokens(&[1; 5], &mut memory).is_err());
        assert!(network.read_tokens(&[], &mut memory).is_err());
        assert!(network.read_tokens(&[WORDS as u32], &mut memory).is_err());
        assert!(network.read_tokens(&[1; 4], &mut memory).is_ok());
        assert!(Network::read(&mut Cursor::new(b"not a model".to_vec())).is_err());
    }
}
