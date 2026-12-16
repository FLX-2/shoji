//! Following a thread's pull request on GitHub after Push: its checks, what people said on it, and the merge,
//! through the person's own GitHub command line (`gh`) and its sign-in. Shoji keeps no GitHub token of its own.
//! Every call is GitHub's REST API by way of `gh api`, which fills in the project's owner and name from its remote.

use std::io::Write;
use std::process::{Command, Stdio};

use serde::Serialize;
use serde_json::{json, Value};

/// A check on the pull request's latest commit.
#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Check {
    pub name: String,
    /// "running", "passed", "failed" or "skipped". A run GitHub cancelled because a newer one started is skipped,
    /// not failed: nothing in the work broke.
    pub state: &'static str,
    pub url: Option<String>,
    /// The GitHub Actions job behind the check, whose log says what failed.
    pub job: Option<u64>,
}

/// Something a person wrote on the pull request: a comment, a review, or a note on a line.
#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Said {
    /// Unique across the three kinds, so the app can tell what it has already seen.
    pub id: String,
    pub author: String,
    pub body: String,
    pub path: Option<String>,
    pub line: Option<u64>,
    pub url: Option<String>,
    /// The person asked for changes in a review, rather than only commenting.
    pub changes: bool,
}

#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Pull {
    pub number: u64,
    pub url: String,
    /// "open", "merged" or "closed".
    pub state: &'static str,
    /// The commit the checks ran on.
    pub head: String,
    pub checks: Vec<Check>,
    pub said: Vec<Said>,
}

/// Runs `gh` in the project, with `input` on its standard input when given.
fn gh(repo: &str, args: &[&str], input: Option<&str>) -> Result<String, String> {
    let mut command = Command::new("gh");
    command
        .args(args)
        .current_dir(repo)
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .env_remove("SHOJI_API_KEY")
        .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            NO_GH.to_string()
        } else {
            format!("Couldn't run gh: {e}")
        }
    })?;
    if let (Some(text), Some(mut stdin)) = (input, child.stdin.take()) {
        stdin.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err(refused(&String::from_utf8_lossy(&out.stderr)))
    }
}

pub const NO_GH: &str = "Shoji follows pull requests through GitHub's gh. Install it from cli.github.com and run gh auth login, then push again.";

/// What gh said when it failed, in words the person can act on.
fn refused(said: &str) -> String {
    let said = said.trim();
    if said.contains("gh auth login") || said.contains("HTTP 401") {
        "gh isn't signed in to GitHub. Run gh auth login in a terminal, then try again.".into()
    } else if said.contains("none of the git remotes") || said.contains("not a git repository") {
        "This project's remote isn't on GitHub, so Shoji can't follow its pull request.".into()
    } else if said.contains("HTTP 404") {
        "GitHub couldn't find this project. Check that gh is signed in to an account that can see it.".into()
    } else {
        said.lines().find(|l| !l.trim().is_empty()).unwrap_or(said).trim().to_string()
    }
}

fn json_of(text: &str) -> Result<Value, String> {
    serde_json::from_str(text).map_err(|e| format!("GitHub answered in a way Shoji didn't expect: {e}"))
}

/// The branch's pull request, the newest first, from GitHub's list of pull requests for that head.
fn pull_from(list: &Value) -> Option<(u64, String, &'static str, String)> {
    let pr = list.as_array()?.first()?;
    let state = if !pr["merged_at"].is_null() {
        "merged"
    } else if pr["state"] == "open" {
        "open"
    } else {
        "closed"
    };
    Some((
        pr["number"].as_u64()?,
        pr["html_url"].as_str()?.to_string(),
        state,
        pr["head"]["sha"].as_str().unwrap_or_default().to_string(),
    ))
}

/// The Actions job in a check's link, as in …/actions/runs/1/job/2.
fn job_of(url: &str) -> Option<u64> {
    url.split_once("/job/")?.1.split(|c: char| !c.is_ascii_digit()).next()?.parse().ok()
}

/// The checks on a commit, from its check runs and the older commit statuses some services still post.
fn checks_from(runs: &Value, status: &Value) -> Vec<Check> {
    let mut checks: Vec<Check> = runs["check_runs"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|run| {
            let state = match (run["status"].as_str(), run["conclusion"].as_str()) {
                (Some("completed"), Some("success")) => "passed",
                (Some("completed"), Some("failure" | "timed_out" | "action_required" | "startup_failure")) => "failed",
                (Some("completed"), _) => "skipped",
                _ => "running",
            };
            let url = run["details_url"].as_str().or(run["html_url"].as_str()).map(str::to_string);
            Check {
                name: run["name"].as_str().unwrap_or("Check").to_string(),
                state,
                job: (run["app"]["slug"] == "github-actions").then(|| url.as_deref().and_then(job_of)).flatten(),
                url,
            }
        })
        .collect();
    checks.extend(status["statuses"].as_array().into_iter().flatten().map(|s| Check {
        name: s["context"].as_str().unwrap_or("Status").to_string(),
        state: match s["state"].as_str() {
            Some("success") => "passed",
            Some("failure" | "error") => "failed",
            _ => "running",
        },
        url: s["target_url"].as_str().map(str::to_string),
        job: None,
    }));
    // A check that ran again keeps only its newest result, which GitHub lists first.
    let mut seen = std::collections::HashSet::new();
    checks.retain(|c| seen.insert(c.name.clone()));
    checks
}

fn by_a_person(item: &Value) -> bool {
    item["user"]["type"] != "Bot" && !item["user"]["login"].as_str().unwrap_or_default().ends_with("[bot]")
}

/// What people wrote on the pull request. Bots' comments (previews, coverage, summaries) aren't asks, an approval
/// with nothing written says nothing to fix, and a note on a line the work has since changed is already answered.
fn said_from(comments: &Value, reviews: &Value, notes: &Value) -> Vec<Said> {
    let text = |v: &Value| v["body"].as_str().unwrap_or_default().trim().to_string();
    let author = |v: &Value| v["user"]["login"].as_str().unwrap_or_default().to_string();
    let url = |v: &Value| v["html_url"].as_str().map(str::to_string);
    let list = |v: &Value| v.as_array().cloned().unwrap_or_default();
    let mut said = Vec::new();
    for c in list(comments).iter().filter(|c| by_a_person(c) && !text(c).is_empty()) {
        said.push(Said {
            id: format!("c{}", c["id"]),
            author: author(c),
            body: text(c),
            path: None,
            line: None,
            url: url(c),
            changes: false,
        });
    }
    for r in list(reviews).iter().filter(|r| by_a_person(r) && !text(r).is_empty()) {
        said.push(Said {
            id: format!("v{}", r["id"]),
            author: author(r),
            body: text(r),
            path: None,
            line: None,
            url: url(r),
            changes: r["state"] == "CHANGES_REQUESTED",
        });
    }
    for n in list(notes).iter().filter(|n| by_a_person(n) && !text(n).is_empty() && !n["line"].is_null()) {
        said.push(Said {
            id: format!("r{}", n["id"]),
            author: author(n),
            body: text(n),
            path: n["path"].as_str().map(str::to_string),
            line: n["line"].as_u64(),
            url: url(n),
            changes: false,
        });
    }
    said
}

/// The branch's pull request as it stands, or None when the branch has none.
pub fn state(repo: &str, branch: &str) -> Result<Option<Pull>, String> {
    let list = json_of(&gh(repo, &["api", &format!("repos/{{owner}}/{{repo}}/pulls?head={{owner}}:{branch}&state=all")], None)?)?;
    let Some((number, url, state, head)) = pull_from(&list) else {
        return Ok(None);
    };
    let get = |path: String| gh(repo, &["api", &path], None).and_then(|t| json_of(&t));
    let runs = get(format!("repos/{{owner}}/{{repo}}/commits/{head}/check-runs?per_page=100"))?;
    let status = get(format!("repos/{{owner}}/{{repo}}/commits/{head}/status"))?;
    let comments = get(format!("repos/{{owner}}/{{repo}}/issues/{number}/comments?per_page=100"))?;
    let reviews = get(format!("repos/{{owner}}/{{repo}}/pulls/{number}/reviews?per_page=100"))?;
    let notes = get(format!("repos/{{owner}}/{{repo}}/pulls/{number}/comments?per_page=100"))?;
    Ok(Some(Pull {
        number,
        url,
        state,
        head,
        checks: checks_from(&runs, &status),
        said: said_from(&comments, &reviews, &notes),
    }))
}

/// Opens a pull request for a pushed branch into the project's default branch, or finds the one it has. True
/// when it opened a new one.
pub fn open(repo: &str, branch: &str, title: &str, body: &str) -> Result<(Pull, bool), String> {
    if let Some(pull) = state(repo, branch)?.filter(|p| p.state == "open") {
        return Ok((pull, false));
    }
    let base = gh(repo, &["api", "repos/{owner}/{repo}", "--jq", ".default_branch"], None)?;
    let request = json!({ "title": title, "head": branch, "base": base.trim(), "body": body }).to_string();
    gh(repo, &["api", "-X", "POST", "repos/{owner}/{repo}/pulls", "--input", "-"], Some(&request))?;
    let pull = state(repo, branch)?
        .ok_or_else(|| "GitHub opened the pull request but didn't list it. Look for it on GitHub.".to_string())?;
    Ok((pull, true))
}

/// The end of a failed job's log, where the failure is, without timestamps, colours or the cleanup after it.
pub fn excerpt(log: &str) -> String {
    const KEEP_LINES: usize = 60;
    const KEEP_CHARS: usize = 4000;
    let strip = |line: &str| {
        let line = line.split_once(' ').filter(|(t, _)| t.len() > 20 && t.ends_with('Z')).map_or(line, |(_, rest)| rest);
        let mut out = String::new();
        let mut chars = line.chars().peekable();
        while let Some(c) = chars.next() {
            if c == '\u{1b}' {
                // An ANSI colour: ESC [ … letter.
                for d in chars.by_ref() {
                    if d.is_ascii_alphabetic() {
                        break;
                    }
                }
            } else {
                out.push(c);
            }
        }
        out.trim_end().to_string()
    };
    let lines: Vec<String> = log.lines().map(strip).collect();
    let end = lines
        .iter()
        .rposition(|l| l.starts_with("##[error]Process completed"))
        .or_else(|| lines.iter().rposition(|l| l.starts_with("##[error]")).map(|i| i + 1))
        .unwrap_or(lines.len());
    let kept: Vec<&str> = lines[end.saturating_sub(KEEP_LINES)..end]
        .iter()
        .map(String::as_str)
        .filter(|l| !l.trim().is_empty())
        .collect();
    let text = kept.join("\n");
    match text.char_indices().rev().nth(KEEP_CHARS) {
        Some((at, _)) => text[at..].to_string(),
        None => text,
    }
}

/// What a failed GitHub Actions job printed where it failed.
pub fn failure(repo: &str, job: u64) -> Result<String, String> {
    gh(repo, &["api", &format!("repos/{{owner}}/{{repo}}/actions/jobs/{job}/logs")], None).map(|log| excerpt(&log))
}

/// Merges the pull request, on the person's press only: a squash where the project allows it, or else the way
/// it does allow.
pub fn merge(repo: &str, number: u64) -> Result<(), String> {
    let mut last = String::new();
    for method in ["squash", "merge", "rebase"] {
        let path = format!("repos/{{owner}}/{{repo}}/pulls/{number}/merge");
        match gh(repo, &["api", "-X", "PUT", &path, "-f", &format!("merge_method={method}")], None) {
            Ok(_) => return Ok(()),
            Err(e) if e.contains("not allowed") => last = e,
            Err(e) => return Err(merge_refused(&e)),
        }
    }
    Err(merge_refused(&last))
}

fn merge_refused(said: &str) -> String {
    if said.contains("not mergeable") || said.contains("HTTP 405") {
        "GitHub won't merge it yet: a required check or review is missing, or it conflicts with its base.".into()
    } else if said.contains("Head branch was modified") || said.contains("HTTP 409") {
        "The branch changed while merging. Wait for its checks, then merge again.".into()
    } else {
        said.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> Value {
        let text = match name {
            "pulls" => include_str!("../tests/fixtures/pr/pulls.json"),
            "check-runs" => include_str!("../tests/fixtures/pr/check-runs.json"),
            "status" => include_str!("../tests/fixtures/pr/status.json"),
            "issue-comments" => include_str!("../tests/fixtures/pr/issue-comments.json"),
            "reviews" => include_str!("../tests/fixtures/pr/reviews.json"),
            "review-comments" => include_str!("../tests/fixtures/pr/review-comments.json"),
            _ => unreachable!(),
        };
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn finds_the_branchs_pull_request() {
        let (number, url, state, head) = pull_from(&fixture("pulls")).unwrap();
        assert_eq!((number, state), (127, "open"));
        assert_eq!(url, "https://github.com/FLX-2/shoji/pull/127");
        assert_eq!(head.len(), 40);
        assert_eq!(pull_from(&json!([])), None);
        let merged = json!([{ "number": 3, "html_url": "u", "state": "closed", "merged_at": "2026-12-01T00:00:00Z", "head": { "sha": "a" } }]);
        assert_eq!(pull_from(&merged).unwrap().2, "merged");
    }

    #[test]
    fn reads_checks_and_counts_a_cancelled_run_as_skipped() {
        let checks = checks_from(&fixture("check-runs"), &fixture("status"));
        assert_eq!(checks.len(), 9);
        let mac_intel = checks.iter().find(|c| c.name == "Desktop app (macOS Intel)").unwrap();
        assert_eq!(mac_intel.state, "skipped");
        let tests = checks.iter().find(|c| c.name == "Typecheck, test and build").unwrap();
        assert_eq!((tests.state, tests.job), ("passed", Some(149382351139)));
        // Vercel's check links to Vercel, not to a job.
        assert_eq!(checks.iter().find(|c| c.name == "Vercel Preview Comments").unwrap().job, None);
        assert_eq!(checks.iter().find(|c| c.name == "Vercel").unwrap().state, "passed");
        let failing = json!({ "check_runs": [
            { "name": "test", "status": "completed", "conclusion": "failure", "details_url": "https://github.com/a/b/actions/runs/1/job/22", "app": { "slug": "github-actions" } },
            { "name": "test", "status": "completed", "conclusion": "success", "details_url": "x", "app": { "slug": "github-actions" } },
            { "name": "lint", "status": "in_progress", "conclusion": null, "app": { "slug": "github-actions" } }
        ]});
        let checks = checks_from(&failing, &json!({}));
        assert_eq!(checks.iter().map(|c| c.state).collect::<Vec<_>>(), ["failed", "running"]);
        assert_eq!(checks[0].job, Some(22));
    }

    #[test]
    fn keeps_what_people_wrote_and_leaves_out_bots() {
        let said = said_from(&fixture("issue-comments"), &fixture("reviews"), &fixture("review-comments"));
        let ids: Vec<&str> = said.iter().map(|s| s.id.as_str()).collect();
        // Vercel's preview comment, the bare approval, the empty review and the outdated note are all left out.
        assert_eq!(ids, ["v3102", "r501", "r502"]);
        assert!(said[0].changes);
        assert_eq!((said[1].path.as_deref(), said[1].line), (Some("src/components/PricingCards.tsx"), Some(14)));
    }

    #[test]
    fn cuts_a_failed_log_down_to_where_it_failed() {
        let got = excerpt(include_str!("../tests/fixtures/pr/failed-job.txt"));
        assert!(got.contains("FAIL  runtime/test/preview.test.ts"));
        assert!(got.contains("Error: Test timed out in 20000ms."));
        assert!(!got.contains("Post job cleanup"));
        assert!(!got.contains('\u{1b}'));
        assert!(!got.contains("2026-11-13T03"));
        assert!(got.chars().count() <= 4001);
    }

    #[test]
    fn says_what_to_do_when_gh_refuses() {
        assert!(refused("To get started with GitHub CLI, please run:  gh auth login").starts_with("gh isn't signed in"));
        assert!(refused("none of the git remotes configured for this repository point to a known GitHub host").contains("isn't on GitHub"));
        assert_eq!(refused("\nsomething else\nmore"), "something else");
        assert!(merge_refused("Pull Request is not mergeable (HTTP 405)").starts_with("GitHub won't merge it yet"));
    }
}

