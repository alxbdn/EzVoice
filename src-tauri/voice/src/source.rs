pub fn decode(bytes: &[u8]) -> Option<String> {
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        let units: Vec<u16> = rest.chunks_exact(2).map(|pair| u16::from_le_bytes([pair[0], pair[1]])).collect();
        return String::from_utf16(&units).ok();
    }
    let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    if bytes.contains(&0) {
        return None;
    }
    Some(std::str::from_utf8(bytes).map_or_else(|_| western(bytes), String::from))
}

fn western(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|&byte| match byte {
            0x80 => '€',
            0x85 => '…',
            0x8C => 'Œ',
            0x91 | 0x92 => '\'',
            0x93 | 0x94 => '"',
            0x95 => '•',
            0x96 | 0x97 => '–',
            0x9C => 'œ',
            _ => char::from(byte),
        })
        .collect()
}

pub fn unwrap_lines(text: &str) -> String {
    let mut joined = String::with_capacity(text.len());
    let mut in_code = false;
    for line in text.lines() {
        let fence = line.trim_start().starts_with("```");
        let goes_on = !in_code
            && !fence
            && line.trim_start().starts_with(char::is_lowercase)
            && joined
                .trim_end_matches([' ', '*', '_', '`'])
                .ends_with(|last: char| last.is_alphanumeric() || ",;'’)".contains(last));
        if !joined.is_empty() {
            joined.push(if goes_on { ' ' } else { '\n' });
        }
        joined.push_str(if goes_on { line.trim_start() } else { line });
        in_code ^= fence;
    }
    joined
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_usual_text_files() {
        assert_eq!(decode("é".as_bytes()).unwrap(), "é");
        assert_eq!(decode(b"\xEF\xBB\xBFok").unwrap(), "ok");
        assert_eq!(decode(b"\xFF\xFEo\0k\0").unwrap(), "ok");
        assert_eq!(decode(b"d\xE9j\xE0, l\x92\x9Cuf").unwrap(), "déjà, l'œuf");
        assert!(decode(b"PK\x03\x04\0\0").is_none());
    }

    #[test]
    fn joins_a_sentence_cut_over_two_lines() {
        assert_eq!(unwrap_lines("Une phrase\ncoupée ici.\nUne autre."), "Une phrase coupée ici.\nUne autre.");
        assert_eq!(unwrap_lines("Un titre\n\nle texte"), "Un titre\n\nle texte");
        assert_eq!(unwrap_lines("Fin.\n---\nsuite"), "Fin.\n---\nsuite");
        assert_eq!(unwrap_lines("- un\n- deux"), "- un\n- deux");
        assert_eq!(unwrap_lines("```\nlet a\nlet b\n```\nfin"), "```\nlet a\nlet b\n```\nfin");
    }
}
