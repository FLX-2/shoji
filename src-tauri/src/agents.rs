//! The coding agents the person has installed, which Shoji can run as seats on their own sign-in:
//! Claude Code on a Claude plan and Codex on a ChatGPT plan. Shoji only looks for the programs here;
//! the runtime starts them, and each signs in on its own.

use std::path::{Path, PathBuf};

use serde::Serialize;

/// An agent Shoji found: which one, and where.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Found {
    pub kind: &'static str,
    pub path: String,
}

/// Each agent Shoji knows, by its kind and its program's name.
const AGENTS: [(&str, &str); 2] = [("claude-code", "claude"), ("codex", "codex")];

/// The folders an agent's installer puts it in when they aren't on PATH: Claude Code's own installer
/// uses ~/.local/bin, and its older one ~/.claude/local.
fn extra_dirs(home: Option<&Path>) -> Vec<PathBuf> {
    home.map(|h| vec![h.join(".local").join("bin"), h.join(".claude").join("local")])
        .unwrap_or_default()
}

/// Where a program is in these folders, with Windows' .exe and npm's .cmd shims counted.
fn find_in(bin: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    let names: Vec<String> = if cfg!(windows) {
        vec![format!("{bin}.exe"), format!("{bin}.cmd"), bin.to_string()]
    } else {
        vec![bin.to_string()]
    };
    dirs.iter()
        .flat_map(|dir| names.iter().map(move |name| dir.join(name)))
        .find(|full| full.is_file())
}

/// The agents on this computer, on PATH or where their installers put them.
pub fn found(path: Option<&str>, home: Option<&Path>) -> Vec<Found> {
    let mut dirs: Vec<PathBuf> = path.map(|p| std::env::split_paths(p).collect()).unwrap_or_default();
    dirs.extend(extra_dirs(home));
    AGENTS
        .iter()
        .filter_map(|(kind, bin)| {
            find_in(bin, &dirs).map(|full| Found { kind, path: full.to_string_lossy().into_owned() })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_agents_on_path_and_in_their_installers_folders() {
        let root = std::env::temp_dir().join(format!("shoji-agents-{}", std::process::id()));
        let on_path = root.join("bin");
        let home = root.join("home");
        std::fs::create_dir_all(&on_path).unwrap();
        std::fs::create_dir_all(home.join(".local").join("bin")).unwrap();
        let codex = if cfg!(windows) { "codex.cmd" } else { "codex" };
        let claude = if cfg!(windows) { "claude.exe" } else { "claude" };
        std::fs::write(on_path.join(codex), "").unwrap();
        std::fs::write(home.join(".local").join("bin").join(claude), "").unwrap();
        let path = std::env::join_paths([on_path.clone()]).unwrap();
        let agents = found(path.to_str(), Some(&home));
        assert_eq!(agents.iter().map(|a| a.kind).collect::<Vec<_>>(), ["claude-code", "codex"]);
        assert_eq!(agents[1].path, on_path.join(codex).to_string_lossy());
        assert!(found(Some(""), None).is_empty());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
