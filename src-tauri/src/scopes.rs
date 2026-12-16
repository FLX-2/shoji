//! What a thread's Code view can show besides its uncommitted changes: what its last turn changed, everything
//! on its branch, or one commit. Each is read from git in the thread's own copy and changes nothing there but
//! marking new files as intended, as the uncommitted view already does.

use serde::Serialize;

use super::git;

/// The diff options every view uses, so the same change reads the same in each.
const PLAIN: [&str; 3] = ["--no-color", "--no-ext-diff", "--no-renames"];

/// One commit on a thread's branch.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BranchCommit {
    pub sha: String,
    pub short: String,
    pub subject: String,
    /// When it was committed, in milliseconds since 1970.
    pub at: i64,
}

/// The views a thread has besides its uncommitted changes.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Scopes {
    /// Whether its last turn that built has a checkpoint to compare with.
    pub turn: bool,
    /// The commits on its branch since it was made, newest first.
    pub commits: Vec<BranchCommit>,
}

/// The commit a thread's branch was made from: the first entry of the branch's own log, which git writes when
/// the branch is made, while it is still in the branch's history. Without that log, where the branch meets the
/// project's own HEAD.
pub fn base_of(repo: &str, dir: &str, branch: &str) -> Result<String, String> {
    let made = git(dir, &["reflog", "show", "--format=%H", &format!("refs/heads/{branch}"), "--"])
        .ok()
        .and_then(|log| log.lines().filter(|l| !l.trim().is_empty()).last().map(str::to_string));
    if let Some(sha) = made {
        if git(dir, &["merge-base", "--is-ancestor", &sha, branch]).is_ok() {
            return Ok(sha);
        }
    }
    let head = git(repo, &["rev-parse", "HEAD"])?;
    Ok(git(dir, &["merge-base", branch, head.trim()])?.trim().to_string())
}

/// The commits on `branch` since `base`, newest first.
pub fn commits(dir: &str, base: &str, branch: &str) -> Result<Vec<BranchCommit>, String> {
    let log = git(dir, &["log", "--format=%H%x1f%h%x1f%s%x1f%ct", &format!("{base}..{branch}"), "--"])?;
    Ok(log
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\u{1f}');
            Some(BranchCommit {
                sha: parts.next()?.to_string(),
                short: parts.next()?.to_string(),
                subject: parts.next()?.to_string(),
                at: parts.next()?.trim().parse::<i64>().ok()? * 1000,
            })
        })
        .collect())
}

/// The copy as it is now against a commit: a checkpoint for the last turn, or the branch's base for all of it.
/// With `upto`, the copy is put away, so the view runs to that branch's last commit instead.
pub fn since(dir: &str, commit: &str, upto: Option<&str>) -> Result<String, String> {
    let mut args = vec!["diff", commit];
    match upto {
        Some(branch) => args.push(branch),
        None => {
            git(dir, &["add", "--all", "--intent-to-add", "."])?;
        }
    }
    args.extend(PLAIN);
    git(dir, &args)
}

/// What one commit on the branch changed. Only a commit among `on_branch` is shown.
pub fn commit(dir: &str, sha: &str, on_branch: &[BranchCommit]) -> Result<String, String> {
    if !on_branch.iter().any(|c| c.sha == sha) {
        return Err("That commit isn't on this thread's branch.".into());
    }
    let mut args = vec!["show", "--format="];
    args.extend(PLAIN);
    args.push(sha);
    git(dir, &args)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;
    use std::process::Command;

    fn run(dir: &str, args: &[&str]) {
        let out = Command::new("git")
            .args(args)
            .current_dir(dir)
            .envs([("GIT_AUTHOR_NAME", "t"), ("GIT_AUTHOR_EMAIL", "t@t"), ("GIT_COMMITTER_NAME", "t"), ("GIT_COMMITTER_EMAIL", "t@t")])
            .output()
            .unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    }

    /// A project with one commit, and a thread's copy on its own branch made from it, as Shoji makes them.
    fn project(name: &str) -> (String, String) {
        let root = std::env::temp_dir().join(format!("shoji-scopes-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let repo = root.join("repo");
        fs::create_dir_all(&repo).unwrap();
        let r = repo.display().to_string();
        run(&r, &["init", "--quiet", "-b", "main"]);
        fs::write(repo.join("a.txt"), "one\n").unwrap();
        run(&r, &["add", "."]);
        run(&r, &["commit", "--quiet", "-m", "start"]);
        let copy = root.join("copy").display().to_string();
        run(&r, &["worktree", "add", "--quiet", "-b", "shoji/toggle", &copy, "HEAD"]);
        (r, copy)
    }

    #[test]
    fn lists_the_branch_commits_since_it_was_made_even_after_the_project_moves_on() {
        let (repo, copy) = project("commits");
        let at = |p: &str| Path::new(&copy).join(p);
        fs::write(at("a.txt"), "two\n").unwrap();
        run(&copy, &["commit", "--quiet", "-am", "First turn"]);
        fs::write(at("b.txt"), "new\n").unwrap();
        run(&copy, &["add", "."]);
        run(&copy, &["commit", "--quiet", "-m", "Second turn"]);
        // The project's own branch gets a commit of its own after the thread began.
        fs::write(Path::new(&repo).join("c.txt"), "elsewhere\n").unwrap();
        run(&repo, &["add", "."]);
        run(&repo, &["commit", "--quiet", "-m", "Elsewhere"]);

        let base = base_of(&repo, &copy, "shoji/toggle").unwrap();
        let found = commits(&copy, &base, "shoji/toggle").unwrap();
        assert_eq!(found.iter().map(|c| c.subject.as_str()).collect::<Vec<_>>(), ["Second turn", "First turn"]);
        assert!(found[0].at > 0);

        let first = commit(&copy, &found[1].sha, &found).unwrap();
        assert!(first.contains("-one") && first.contains("+two"));
        assert!(!first.contains("b.txt"));
        assert!(commit(&copy, &base, &found).is_err());
    }

    #[test]
    fn shows_the_whole_branch_with_new_files_and_without_the_project_s_own_later_work() {
        let (repo, copy) = project("branch");
        let at = |p: &str| Path::new(&copy).join(p);
        fs::write(at("a.txt"), "two\n").unwrap();
        run(&copy, &["commit", "--quiet", "-am", "First turn"]);
        fs::write(at("new.txt"), "uncommitted\n").unwrap();
        fs::write(Path::new(&repo).join("c.txt"), "elsewhere\n").unwrap();
        run(&repo, &["add", "."]);
        run(&repo, &["commit", "--quiet", "-m", "Elsewhere"]);

        let base = base_of(&repo, &copy, "shoji/toggle").unwrap();
        let all = since(&copy, &base, None).unwrap();
        assert!(all.contains("+two"));
        assert!(all.contains("+uncommitted"));
        assert!(!all.contains("c.txt"));

        // Once the copy is put away, the project still has the branch: the view runs to its last commit.
        let put_away = since(&repo, &base, Some("shoji/toggle")).unwrap();
        assert!(put_away.contains("+two"));
        assert!(!put_away.contains("uncommitted"));
    }
}
