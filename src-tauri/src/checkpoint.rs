//! Checkpoints: the thread's copy of the project as it was when each run started, kept as a git commit that no
//! branch points at, so rewinding a thread can put its files back as they were. The project's history, its
//! branches and its own index are never touched: each checkpoint is written through an index of its own.

use std::path::Path;
use std::process::Command;

/// Runs git in `dir` with the extra environment given.
fn git(dir: &str, args: &[&str], env: &[(&str, &str)]) -> Result<String, String> {
    let mut command = Command::new("git");
    command
        .args(["-c", "core.quotePath=false"])
        .args(args)
        .current_dir(dir)
        .envs(env.iter().copied())
        .env_remove("SHOJI_API_KEY");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let out = super::in_turn(&mut command, super::GIT_WAIT).map_err(|e| format!("Couldn't run git: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim_end().to_string())
    } else {
        Err(super::plain_git(&String::from_utf8_lossy(&out.stderr)))
    }
}

/// A commit holding every file in `dir` that git doesn't ignore, as it is now, on top of HEAD.
fn snapshot(dir: &str) -> Result<String, String> {
    let index = git(dir, &["rev-parse", "--git-path", "shoji-checkpoint-index"], &[])?;
    let index = if Path::new(&index).is_absolute() { index } else { Path::new(dir).join(index).display().to_string() };
    let own = [("GIT_INDEX_FILE", index.as_str())];
    let made = (|| {
        git(dir, &["read-tree", "HEAD"], &own)?;
        git(dir, &["add", "--all", "--", "."], &own)?;
        let tree = git(dir, &["write-tree"], &own)?;
        // Named, so a project with no git identity set can still be checkpointed.
        let who = [
            ("GIT_AUTHOR_NAME", "Shoji"),
            ("GIT_AUTHOR_EMAIL", "checkpoint@shoji.local"),
            ("GIT_COMMITTER_NAME", "Shoji"),
            ("GIT_COMMITTER_EMAIL", "checkpoint@shoji.local"),
        ];
        git(dir, &["commit-tree", &tree, "-p", "HEAD", "-m", "Shoji checkpoint"], &who)
    })();
    let _ = std::fs::remove_file(&index);
    made
}

/// Keeps the copy as it is now, before run `run` changes it, and returns the checkpoint's commit. A ref of
/// Shoji's own keeps git from cleaning it away.
pub fn take(dir: &str, run: i64) -> Result<String, String> {
    let sha = snapshot(dir)?;
    git(dir, &["update-ref", &format!("refs/shoji/checkpoints/{run}"), &sha], &[])?;
    Ok(sha)
}

/// Puts the copy's files back as they were at `checkpoint`: what changed since goes back, and files made since
/// go. Files git ignores, such as packages and builds, are left alone.
pub fn restore(dir: &str, checkpoint: &str) -> Result<(), String> {
    let now = snapshot(dir)?;
    let made = git(dir, &["diff", "--name-only", "--no-renames", "--diff-filter=A", "-z", checkpoint, &now], &[])?;
    for path in made.split('\0').filter(|p| !p.is_empty()) {
        let _ = std::fs::remove_file(Path::new(dir).join(path));
        let _ = git(dir, &["rm", "--cached", "--quiet", "--ignore-unmatch", "--", path], &[]);
    }
    git(dir, &["restore", &format!("--source={checkpoint}"), "--worktree", "--", "."], &[])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn repo(name: &str) -> String {
        let dir = std::env::temp_dir().join(format!("shoji-checkpoint-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let d = dir.display().to_string();
        let who = [("GIT_AUTHOR_NAME", "t"), ("GIT_AUTHOR_EMAIL", "t@t"), ("GIT_COMMITTER_NAME", "t"), ("GIT_COMMITTER_EMAIL", "t@t")];
        git(&d, &["init", "--quiet"], &[]).unwrap();
        fs::write(dir.join("a.txt"), "one\n").unwrap();
        fs::write(dir.join(".gitignore"), "node_modules/\n").unwrap();
        git(&d, &["add", "."], &[]).unwrap();
        git(&d, &["commit", "--quiet", "-m", "start"], &who).unwrap();
        d
    }

    #[test]
    fn puts_the_files_back_as_they_were_when_the_run_started() {
        let d = repo("back");
        let at = |p: &str| Path::new(&d).join(p);
        // Work from an earlier turn, not yet committed, is part of the checkpoint.
        fs::write(at("a.txt"), "two\n").unwrap();
        fs::write(at("kept.txt"), "kept\n").unwrap();
        let checkpoint = take(&d, 7).unwrap();
        // The run changes a file, makes one, deletes one, and installs packages.
        fs::write(at("a.txt"), "three\n").unwrap();
        fs::write(at("new.txt"), "new\n").unwrap();
        fs::remove_file(at("kept.txt")).unwrap();
        fs::create_dir_all(at("node_modules/x")).unwrap();
        fs::write(at("node_modules/x/i.js"), "1").unwrap();

        restore(&d, &checkpoint).unwrap();
        assert_eq!(fs::read_to_string(at("a.txt")).unwrap(), "two\n");
        assert_eq!(fs::read_to_string(at("kept.txt")).unwrap(), "kept\n");
        assert!(!at("new.txt").exists());
        // What git ignores is left alone.
        assert!(at("node_modules/x/i.js").exists());
        // The branch didn't move, the checkpoint is kept by a ref, and the project's index is as it was.
        assert_eq!(git(&d, &["rev-list", "--count", "HEAD"], &[]).unwrap(), "1");
        assert_eq!(git(&d, &["rev-parse", "refs/shoji/checkpoints/7"], &[]).unwrap(), checkpoint);
        assert_eq!(git(&d, &["diff", "--cached", "--name-only"], &[]).unwrap(), "");
        let _ = fs::remove_dir_all(&d);
    }
}
