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
    fn joins_a_sentence_cut_over_two_lines() {
        assert_eq!(unwrap_lines("Une phrase\ncoupée ici.\nUne autre."), "Une phrase coupée ici.\nUne autre.");
        assert_eq!(unwrap_lines("Un titre\n\nle texte"), "Un titre\n\nle texte");
        assert_eq!(unwrap_lines("Fin.\n---\nsuite"), "Fin.\n---\nsuite");
        assert_eq!(unwrap_lines("- un\n- deux"), "- un\n- deux");
        assert_eq!(unwrap_lines("```\nlet a\nlet b\n```\nfin"), "```\nlet a\nlet b\n```\nfin");
    }
}
