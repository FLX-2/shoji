//! Windows' Redirection Guard, which stops a process and everything it starts from following links that an ordinary
//! user made. Windows' own installer runs under it, so a Shoji opened from the installer's last page inherits it.
//! A thread's copy borrows the project's packages through such links, and cargo is one on a machine set up with
//! rustup, so under the guard npm and cargo couldn't start and no test could run. A process can't take the guard
//! off itself, but one the desktop opens doesn't have it, so Shoji has the desktop open it again.

use std::ffi::c_void;
use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::{Duration, SystemTime};

/// ProcessRedirectionTrustPolicy, whose first bit is set while the guard is enforced.
const POLICY: i32 = 16;
const ENFORCED: u32 = 1;

/// Opened again this recently and still guarded, the desktop is under the guard too, so trying again would only
/// loop. Shoji opens as it is.
const AGAIN_AFTER: Duration = Duration::from_secs(60);

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetCurrentProcess() -> *mut c_void;
    fn GetProcessMitigationPolicy(process: *mut c_void, policy: i32, buffer: *mut c_void, length: usize) -> i32;
}

/// Whether this process is under the guard. A Windows from before it has none.
fn guarded() -> bool {
    let mut flags = 0u32;
    // SAFETY: the policy is one 32-bit value, and the buffer is exactly that.
    let read = unsafe { GetProcessMitigationPolicy(GetCurrentProcess(), POLICY, (&raw mut flags).cast(), size_of::<u32>()) };
    read != 0 && flags & ENFORCED != 0
}

/// Whether Shoji did this a moment ago, by when it last wrote its note.
fn just_tried(note: &Path) -> bool {
    let written = fs::metadata(note).and_then(|m| m.modified());
    written.is_ok_and(|at| SystemTime::now().duration_since(at).is_ok_and(|ago| ago < AGAIN_AFTER))
}

/// Has the desktop open Shoji again when this one is under the guard. True when it did, and this one should end.
pub fn left() -> bool {
    let note = std::env::temp_dir().join("shoji-opened-again");
    if !guarded() || just_tried(&note) {
        return false;
    }
    let Ok(app) = std::env::current_exe() else { return false };
    // Without the note there'd be no way to tell a loop, so Shoji stays as it is.
    fs::write(&note, "").is_ok() && Command::new("explorer.exe").arg(app).spawn().is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn SetProcessMitigationPolicy(policy: i32, buffer: *const c_void, length: usize) -> i32;
    }

    #[test]
    fn sees_the_guard_once_it_is_on() {
        assert!(!guarded());
        let flags = ENFORCED;
        // SAFETY: as above. The guard stays on for the rest of the test process, and no other test follows a link
        // an ordinary user made after this one.
        assert_ne!(unsafe { SetProcessMitigationPolicy(POLICY, (&raw const flags).cast(), size_of::<u32>()) }, 0);
        assert!(guarded());
    }

    #[test]
    fn does_not_open_again_twice_in_a_row() {
        let note = std::env::temp_dir().join(format!("shoji-opened-again-{}", std::process::id()));
        assert!(!just_tried(&note));
        fs::write(&note, "").unwrap();
        assert!(just_tried(&note));
        fs::remove_file(&note).unwrap();
    }
}
