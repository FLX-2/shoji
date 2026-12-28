//! Shoji on the person's phone. The computer serves one small page on the home network, and on Tailscale when it's
//! there, and carries sealed messages between that page and the app's window. This side can't read them and doesn't
//! decide anything: the window holds the threads, opens each message with the key the phone got from the code on
//! screen, and answers. A message sealed with any other key is only told that the code no longer works. It's
//! off until the person turns it on, and there's no account and no server of Shoji's in between.

use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::Engine;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{Semaphore, oneshot};
use tokio::time::timeout;

use crate::keys;
use crate::proxy::{header, read_head, split_head};

/// The port the phone's page is on. The same one each time, so the page kept on a phone's home screen still opens.
const PORT: u16 = 47465;
/// A sealed message longer than this isn't one the page sends.
const MOST_ASK: usize = 256 * 1024;
/// How long a message may wait for the window's answer. The page asks again after, so a change shows at once
/// without the phone asking over and over.
const HOLD: Duration = Duration::from_secs(25);
/// How long a phone may take to send what it's sending.
const SLOW: Duration = Duration::from_secs(10);
/// Requests at once, over every phone.
const MOST_AT_ONCE: usize = 48;

/// What the page may load and reach: only this computer.
const POLICY: &str = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; \
img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

struct Serving {
    port: u16,
    task: tauri::async_runtime::JoinHandle<()>,
}

#[derive(Default)]
pub struct Phone {
    serving: Mutex<Option<Serving>>,
    /// Messages waiting for the window's answer.
    waiting: Mutex<HashMap<u64, oneshot::Sender<String>>>,
    next: AtomicU64,
    /// The key, when the system keychain can't keep it. It lasts until Shoji closes.
    loose: Mutex<Option<String>>,
}

/// Where a phone finds this computer, and the key that goes with it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneOpen {
    key: String,
    port: u16,
    /// This computer's address on the network it's on, when it's on one.
    home: Option<String>,
    /// Its Tailscale address, which works from anywhere the person's phone is signed in to Tailscale.
    tailscale: Option<String>,
    /// What this computer is called.
    name: String,
}

#[derive(Serialize, Clone)]
struct Ask {
    id: u64,
    body: String,
}

fn new_key() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes))
}

/// The key every paired phone holds: the one kept, or a new one when there is none or `fresh` asks for it.
fn key(phone: &Phone, fresh: bool) -> Result<String, String> {
    if !fresh {
        if let Some(kept) = keys::phone_key().or_else(|| phone.loose.lock().unwrap().clone()) {
            return Ok(kept);
        }
    }
    let made = new_key()?;
    // With no keychain to hold it, the phone is paired until Shoji closes.
    *phone.loose.lock().unwrap() = keys::keep_phone_key(&made).is_err().then(|| made.clone());
    Ok(made)
}

/// The address this computer would use to reach `towards`. Nothing is sent: the system only picks a way out.
fn address_towards(towards: Ipv4Addr) -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket.connect((towards, 9)).ok()?;
    match socket.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if !ip.is_unspecified() && !ip.is_loopback() => Some(ip),
        _ => None,
    }
}

/// Tailscale gives each device an address in 100.64.0.0/10.
fn is_tailscale(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    a == 100 && (64..128).contains(&b)
}

/// Whether a network a computer is on is one it made itself, or a way into somewhere else, rather than the one its
/// phone is on: a VPN, a container's network or a virtual machine's.
fn is_made_up(name: &str) -> bool {
    let name = name.to_lowercase();
    ["vpn", "tun", "tap", "wireguard", "nordlynx", "proton", "tailscale", "zerotier", "vethernet", "virtual", "vmnet", "vmware", "docker", "podman"]
        .iter()
        .any(|word| name.contains(word))
        || ["wg", "br-", "veth", "virbr", "zt", "ppp"].iter().any(|start| name.starts_with(start))
}

/// Of the networks this computer is on, its address on the one a phone at home shares: the way out to the internet
/// when that's a real network, and otherwise the first real one, as when a VPN is the way out.
fn pick_home(on: &[(String, Ipv4Addr)], way_out: Option<Ipv4Addr>) -> Option<Ipv4Addr> {
    let near: Vec<_> = on.iter().filter(|(_, ip)| ip.is_private()).collect();
    let real: Vec<_> = near.iter().filter(|(name, _)| !is_made_up(name)).map(|(_, ip)| *ip).collect();
    real.iter()
        .find(|ip| Some(**ip) == way_out)
        .or_else(|| real.iter().find(|ip| ip.octets()[0] == 192))
        .or_else(|| real.first())
        .copied()
        .or_else(|| near.first().map(|(_, ip)| *ip))
}

fn home_address() -> Option<Ipv4Addr> {
    let on: Vec<_> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter(|at| at.is_oper_up() && !at.is_p2p())
        .filter_map(|at| match at.ip() {
            IpAddr::V4(ip) => Some((at.name, ip)),
            IpAddr::V6(_) => None,
        })
        .collect();
    pick_home(&on, address_towards(Ipv4Addr::new(1, 1, 1, 1)))
}

fn tailscale_address() -> Option<Ipv4Addr> {
    // Tailscale's own DNS address, which only its interface leads to.
    address_towards(Ipv4Addr::new(100, 100, 100, 100)).filter(|ip| is_tailscale(*ip))
}

fn computer_name() -> String {
    #[cfg(windows)]
    let name = std::env::var("COMPUTERNAME").ok();
    #[cfg(unix)]
    let name = {
        let mut buf = [0u8; 256];
        // SAFETY: the buffer is writable for its whole length, and one byte is held back for the end.
        let read = unsafe { libc::gethostname(buf.as_mut_ptr().cast(), buf.len() - 1) };
        (read == 0).then(|| buf.iter().take_while(|b| **b != 0).map(|b| *b as char).collect::<String>())
    };
    name.map(|n| n.trim_end_matches(".local").to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "Your computer".into())
}

/// Opens the page to phones on this network, or says where it's open already.
#[tauri::command]
pub async fn open_phone(app: AppHandle) -> Result<PhoneOpen, String> {
    let phone = app.state::<Phone>();
    let key = key(&phone, false)?;
    let already = phone.serving.lock().unwrap().as_ref().map(|s| s.port);
    let port = match already {
        Some(port) => port,
        None => {
            // Another program on the usual port leaves any free one. The person scans again then.
            let listener = match TcpListener::bind((Ipv4Addr::UNSPECIFIED, PORT)).await {
                Ok(listener) => listener,
                Err(_) => TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).await.map_err(|e| e.to_string())?,
            };
            let port = listener.local_addr().map_err(|e| e.to_string())?.port();
            let task = tauri::async_runtime::spawn(serve(app.clone(), listener));
            // Two presses at once: the second one's listener goes, and the first keeps the port.
            if let Some(late) = phone.serving.lock().unwrap().replace(Serving { port, task }) {
                late.task.abort();
            }
            port
        }
    };
    Ok(PhoneOpen {
        key,
        port,
        home: home_address().map(|ip| ip.to_string()),
        tailscale: tailscale_address().map(|ip| ip.to_string()),
        name: computer_name(),
    })
}

/// Shuts the page. Phones lose the computer until it's opened again, and stay paired.
#[tauri::command]
pub fn close_phone(phone: tauri::State<'_, Phone>) {
    if let Some(serving) = phone.serving.lock().unwrap().take() {
        serving.task.abort();
    }
    phone.waiting.lock().unwrap().clear();
}

/// Makes a new key, which cuts off every phone that has the old one.
#[tauri::command]
pub fn new_phone_key(phone: tauri::State<'_, Phone>) -> Result<String, String> {
    let made = key(&phone, true)?;
    phone.waiting.lock().unwrap().clear();
    Ok(made)
}

/// The window's answer to one message, sealed.
#[tauri::command]
pub fn answer_phone(phone: tauri::State<'_, Phone>, id: u64, body: String) {
    if let Some(waiting) = phone.waiting.lock().unwrap().remove(&id) {
        let _ = waiting.send(body);
    }
}

/// Whether a caller is on this computer's own network or the person's Tailscale. Nobody else is let in, even when the
/// computer can be reached from the internet.
fn is_near(from: IpAddr) -> bool {
    match from {
        IpAddr::V4(ip) => ip.is_private() || ip.is_loopback() || ip.is_link_local() || is_tailscale(ip),
        IpAddr::V6(_) => false,
    }
}

async fn serve(app: AppHandle, listener: TcpListener) {
    let room = Arc::new(Semaphore::new(MOST_AT_ONCE));
    loop {
        let Ok((client, from)) = listener.accept().await else {
            // Out of file handles, say: a moment to recover, rather than a loop that spins.
            tokio::time::sleep(Duration::from_millis(200)).await;
            continue;
        };
        if !is_near(from.ip()) {
            continue;
        }
        let Ok(place) = room.clone().try_acquire_owned() else { continue };
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = handle(app, client).await;
            drop(place);
        });
    }
}

struct Reply {
    status: &'static str,
    kind: String,
    body: Vec<u8>,
    /// A built file whose name changes with what's in it, so a phone can keep it.
    keeps: bool,
}

impl Reply {
    fn of(status: &'static str) -> Self {
        Reply { status, kind: "text/plain".into(), body: Vec::new(), keeps: false }
    }
}

/// The page's own files, and nothing else of the app's.
fn file_for(path: &str) -> Option<String> {
    match path {
        "/" => Some("phone.html".into()),
        "/phone-icon.png" => Some(path[1..].into()),
        _ => {
            let name = path.strip_prefix("/assets/")?;
            let plain = !name.is_empty()
                && !name.contains("..")
                && name.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
            plain.then(|| format!("assets/{name}"))
        }
    }
}

async fn handle(app: AppHandle, mut client: TcpStream) -> std::io::Result<()> {
    let (head, body) = timeout(SLOW, read_head(&mut client)).await??;
    let (first, headers) = split_head(&head);
    let mut words = first.split(' ');
    let (method, target) = (words.next().unwrap_or_default(), words.next().unwrap_or_default());
    let path = target.split('?').next().unwrap_or_default();
    let reply = match (method, path) {
        ("GET", path) => match file_for(path).and_then(|file| app.asset_resolver().get(file)) {
            Some(asset) => Reply {
                status: "200 OK",
                kind: asset.mime_type,
                body: asset.bytes,
                keeps: path.starts_with("/assets/"),
            },
            None => Reply::of("404 Not Found"),
        },
        ("POST", "/ask") => {
            let length = header(&headers, "content-length").and_then(|l| l.parse::<usize>().ok()).unwrap_or(0);
            if length == 0 || length > MOST_ASK {
                Reply::of("413 Content Too Large")
            } else {
                let sealed = timeout(SLOW, read_body(&mut client, body, length)).await??;
                match ask(&app, sealed, &mut client).await {
                    Some(answer) => Reply { body: answer.into_bytes(), ..Reply::of("200 OK") },
                    None => Reply::of("204 No Content"),
                }
            }
        }
        _ => Reply::of("404 Not Found"),
    };
    let cache = if reply.keeps { "public, max-age=31536000, immutable" } else { "no-store" };
    let head = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: {cache}\r\nContent-Security-Policy: {POLICY}\r\n\
         X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n",
        reply.status,
        reply.kind,
        reply.body.len(),
    );
    timeout(SLOW, async {
        client.write_all(head.as_bytes()).await?;
        client.write_all(&reply.body).await?;
        client.shutdown().await
    })
    .await?
}

async fn read_body(client: &mut TcpStream, mut body: Vec<u8>, length: usize) -> std::io::Result<String> {
    let mut chunk = [0u8; 8192];
    while body.len() < length {
        let n = client.read(&mut chunk).await?;
        if n == 0 {
            return Err(std::io::Error::other("closed before the message ended"));
        }
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(length);
    String::from_utf8(body).map_err(std::io::Error::other)
}

/// Hands a sealed message to the window and waits for its answer. None when none came in time, or the phone hung up.
async fn ask(app: &AppHandle, body: String, client: &mut TcpStream) -> Option<String> {
    let phone = app.state::<Phone>();
    let id = phone.next.fetch_add(1, Ordering::Relaxed);
    let (send, answer) = oneshot::channel();
    phone.waiting.lock().unwrap().insert(id, send);
    let mut nothing = [0u8; 1];
    let got = if app.emit_to("main", "phone-ask", Ask { id, body }).is_err() {
        None
    } else {
        tokio::select! {
            answered = timeout(HOLD, answer) => answered.ok().and_then(Result::ok),
            // The page has said all it will, so anything read now is it going away.
            _ = client.read(&mut nothing) => None,
        }
    };
    phone.waiting.lock().unwrap().remove(&id);
    got
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_the_pages_own_files_and_nothing_else() {
        assert_eq!(file_for("/").as_deref(), Some("phone.html"));
        assert_eq!(file_for("/assets/phone-1a2b.js").as_deref(), Some("assets/phone-1a2b.js"));
        assert_eq!(file_for("/phone-icon.png").as_deref(), Some("phone-icon.png"));
        for path in ["/index.html", "/assets/", "/assets/../index.html", "/assets/a/b.js", "/assets/%2e%2e", "/shoji.db", ""] {
            assert_eq!(file_for(path), None, "{path}");
        }
    }

    #[test]
    fn knows_a_tailscale_address() {
        assert!(is_tailscale(Ipv4Addr::new(100, 64, 0, 1)));
        assert!(is_tailscale(Ipv4Addr::new(100, 127, 255, 1)));
        assert!(!is_tailscale(Ipv4Addr::new(100, 128, 0, 1)));
        assert!(!is_tailscale(Ipv4Addr::new(192, 168, 1, 4)));
    }

    #[test]
    fn finds_the_network_the_phone_is_on() {
        let at = |name: &str, d: [u8; 4]| (name.to_string(), Ipv4Addr::from(d));
        let wifi = at("Wi-Fi", [192, 168, 1, 20]);
        let wsl = at("vEthernet (WSL)", [172, 24, 0, 1]);
        let vpn = at("NordLynx", [10, 5, 0, 2]);
        let docker = at("docker0", [172, 17, 0, 1]);
        let office = at("en0", [10, 1, 4, 9]);
        assert_eq!(pick_home(&[wsl.clone(), wifi.clone()], Some(wifi.1)), Some(wifi.1));
        // A VPN is the way out, but the phone is on the Wi-Fi.
        assert_eq!(pick_home(&[vpn.clone(), wsl.clone(), wifi.clone()], Some(vpn.1)), Some(wifi.1));
        assert_eq!(pick_home(&[docker.clone(), office.clone()], Some(office.1)), Some(office.1));
        // Better an unlikely one than none.
        assert_eq!(pick_home(&[docker.clone()], None), Some(docker.1));
        assert_eq!(pick_home(&[at("eth0", [8, 8, 8, 8]), at("lo", [127, 0, 0, 1])], None), None);
    }

    #[test]
    fn lets_in_only_those_nearby() {
        for near in ["192.168.1.4", "10.0.0.8", "127.0.0.1", "100.101.2.3"] {
            assert!(is_near(near.parse().unwrap()), "{near}");
        }
        for far in ["8.8.8.8", "100.128.0.1", "2001:db8::1"] {
            assert!(!is_near(far.parse().unwrap()), "{far}");
        }
    }

    #[test]
    fn makes_a_new_key_each_time() {
        let (one, two) = (new_key().unwrap(), new_key().unwrap());
        assert_ne!(one, two);
        // 32 bytes, in letters that can stand in a link.
        assert_eq!(one.len(), 43);
        assert!(one.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c)));
    }

    #[test]
    fn reads_a_whole_message_and_stops_there() {
        tauri::async_runtime::block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let mut out = TcpStream::connect(listener.local_addr().unwrap()).await.unwrap();
            let (mut client, _) = listener.accept().await.unwrap();
            out.write_all(b"lo there, and more").await.unwrap();
            assert_eq!(read_body(&mut client, b"hel".to_vec(), 11).await.unwrap(), "hello there");
            drop(out);
            assert!(read_body(&mut client, Vec::new(), 500).await.is_err());
        });
    }
}
