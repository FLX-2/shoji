//! Report a problem: opens a new bug report on Shoji's GitHub page with the form's fields filled in. Nothing
//! leaves the computer until the person submits the form there.

/// The bug report form, as .github/ISSUE_TEMPLATE/bug_report.yml names it.
const FORM: &str = "https://github.com/FLX-2/shoji/issues/new?template=bug_report.yml";

/// The longest address Shoji hands to the system. Windows opens a web address through a call that stops
/// reading some way past 2,000 characters, so the report stays under it everywhere.
const LONGEST: usize = 2000;

/// One character as a link's query carries it, keeping only what a URL never reads as anything else.
fn encoded(c: char) -> String {
    let mut bytes = [0; 4];
    c.encode_utf8(&mut bytes)
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// The form's address with its fields filled in. A field's name is one of the form's ids; any other is left
/// out. When everything won't fit, the last field given is cut short, at a whole character.
pub fn issue_url(fields: &[(String, String)]) -> String {
    let known = |name: &str| ["title", "what", "steps", "version", "os", "os-version", "extra"].contains(&name);
    let mut url = FORM.to_string();
    for (name, value) in fields.iter().filter(|(name, value)| known(name) && !value.trim().is_empty()) {
        let start = format!("&{name}=");
        if url.len() + start.len() >= LONGEST {
            break;
        }
        url.push_str(&start);
        for c in value.trim().chars() {
            let next = encoded(c);
            if url.len() + next.len() > LONGEST {
                return url;
            }
            url.push_str(&next);
        }
    }
    url
}

#[cfg(test)]
mod tests {
    use super::*;

    fn field(name: &str, value: &str) -> (String, String) {
        (name.to_string(), value.to_string())
    }

    #[test]
    fn fills_in_the_bug_report_form_and_leaves_out_what_it_has_no_place_for() {
        let url = issue_url(&[
            field("version", "0.6.0"),
            field("os", "Windows"),
            field("what", ""),
            field("redirect", "https://example.com"),
            field("extra", "Stack: scout a/b (low)\nLast error: none & done"),
        ]);
        assert_eq!(
            url,
            "https://github.com/FLX-2/shoji/issues/new?template=bug_report.yml&version=0.6.0&os=Windows\
             &extra=Stack%3A%20scout%20a%2Fb%20%28low%29%0ALast%20error%3A%20none%20%26%20done"
        );
    }

    #[test]
    fn cuts_the_last_field_short_at_a_whole_character_when_the_link_would_run_long() {
        let url = issue_url(&[field("version", "0.6.0"), field("extra", &"né ".repeat(2000))]);
        assert!(url.len() <= LONGEST && url.len() > LONGEST - 9);
        // Never half of a character's bytes: every é is whole.
        assert!(!url.trim_end_matches("%20").trim_end_matches("%C3%A9").ends_with("%C3"));
        assert_eq!(url.matches("%C3").count(), url.matches("%A9").count());
    }
}
