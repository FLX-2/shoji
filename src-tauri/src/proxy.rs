//! The preview's go-between for Design mode. The project's dev server is shown in a frame from another origin,
//! so Shoji can't reach into its pages. With Pick on, the frame loads the same server through this proxy on
//! 127.0.0.1, which passes every request and answer through as it is, except that a page's HTML gets one script
//! tag: Shoji's picker. Each request gets a connection of its own, so every page that comes back can be read
//! whole. Upgrades, such as a dev server's live-reload socket, are passed through untouched.

use std::collections::HashMap;
use std::sync::Mutex;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

const PICKER: &str = include_str!("pick.js");
const PICKER_PATH: &str = "/__shoji/pick.js";
/// A request or answer head longer than this isn't one a dev server sends.
const MOST_HEAD: usize = 64 * 1024;

/// The proxies running, by the dev server each stands in front of, so Pick on the same server reuses one.
#[derive(Default)]
pub struct Proxies(Mutex<HashMap<String, u16>>);

/// The host and port of a dev server on this computer, from its address. Nothing else is proxied.
pub fn local_target(address: &str) -> Result<(String, u16), String> {
    let url = url::Url::parse(address).map_err(|_| "That isn't a web address.".to_string())?;
    let host = url.host_str().unwrap_or_default().to_string();
    if url.scheme() != "http" || !["localhost", "127.0.0.1"].contains(&host.as_str()) {
        return Err("Pick works on a dev server on this computer, at an http://localhost address.".into());
    }
    Ok((host, url.port_or_known_default().unwrap_or(80)))
}

/// Starts a proxy in front of `address`, or finds the one already running, and returns its port.
pub async fn start(proxies: &Proxies, address: &str) -> Result<u16, String> {
    let (host, port) = local_target(address)?;
    let key = format!("{host}:{port}");
    if let Some(port) = proxies.0.lock().unwrap().get(&key) {
        return Ok(*port);
    }
    let listener = TcpListener::bind("127.0.0.1:0").await.map_err(|e| e.to_string())?;
    let own = listener.local_addr().map_err(|e| e.to_string())?.port();
    tauri::async_runtime::spawn(async move {
        while let Ok((client, _)) = listener.accept().await {
            let target = (host.clone(), port);
            tauri::async_runtime::spawn(async move {
                let _ = handle(client, target).await;
            });
        }
    });
    proxies.0.lock().unwrap().insert(key, own);
    Ok(own)
}

/// Reads up to the blank line that ends an HTTP head, and gives back the head and whatever came after it.
pub(crate) async fn read_head(stream: &mut TcpStream) -> std::io::Result<(String, Vec<u8>)> {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 8192];
    loop {
        if let Some(end) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            let rest = buf.split_off(end + 4);
            return Ok((String::from_utf8_lossy(&buf).into_owned(), rest));
        }
        if buf.len() > MOST_HEAD {
            return Err(std::io::Error::other("head too long"));
        }
        let n = stream.read(&mut chunk).await?;
        if n == 0 {
            return Err(std::io::Error::other("closed before the head ended"));
        }
        buf.extend_from_slice(&chunk[..n]);
    }
}

/// A head's first line and its headers, in order.
pub(crate) fn split_head(head: &str) -> (String, Vec<(String, String)>) {
    let mut lines = head.split("\r\n").filter(|l| !l.is_empty());
    let first = lines.next().unwrap_or_default().to_string();
    let headers = lines
        .filter_map(|l| l.split_once(':').map(|(k, v)| (k.trim().to_string(), v.trim().to_string())))
        .collect();
    (first, headers)
}

pub(crate) fn header<'a>(headers: &'a [(String, String)], name: &str) -> Option<&'a str> {
    headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

fn join_head(first: &str, headers: &[(String, String)]) -> Vec<u8> {
    let mut out = format!("{first}\r\n");
    for (k, v) in headers {
        out.push_str(&format!("{k}: {v}\r\n"));
    }
    out.push_str("\r\n");
    out.into_bytes()
}

/// The request as the dev server should get it: addressed to it, with its pages unzipped so the picker can be
/// added, and on a connection that closes after one answer.
fn upstream_request(headers: &[(String, String)], host: &str, port: u16, upgrade: bool) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = headers
        .iter()
        .filter(|(k, _)| {
            let k = k.to_ascii_lowercase();
            k != "host" && k != "accept-encoding" && (upgrade || (k != "connection" && k != "keep-alive"))
        })
        .cloned()
        .collect();
    out.insert(0, ("Host".into(), format!("{host}:{port}")));
    if !upgrade {
        out.push(("Accept-Encoding".into(), "identity".into()));
        out.push(("Connection".into(), "close".into()));
    }
    out
}

/// A chunked body, put back together.
fn unchunk(mut body: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    loop {
        let Some(line_end) = body.windows(2).position(|w| w == b"\r\n") else { break };
        let size = std::str::from_utf8(&body[..line_end])
            .ok()
            .and_then(|s| usize::from_str_radix(s.split(';').next().unwrap_or("").trim(), 16).ok())
            .unwrap_or(0);
        body = &body[line_end + 2..];
        if size == 0 || body.len() < size {
            out.extend_from_slice(&body[..size.min(body.len())]);
            break;
        }
        out.extend_from_slice(&body[..size]);
        body = body.get(size + 2..).unwrap_or_default();
    }
    out
}

/// The page with the picker's script tag added: at the end of its head, or else at its start.
pub fn with_picker(html: &str) -> String {
    let tag = format!("<script src=\"{PICKER_PATH}\" defer></script>");
    match html.to_ascii_lowercase().find("</head>") {
        Some(at) => format!("{}{tag}{}", &html[..at], &html[at..]),
        None => format!("{tag}{html}"),
    }
}

async fn handle(mut client: TcpStream, (host, port): (String, u16)) -> std::io::Result<()> {
    let (head, rest) = read_head(&mut client).await?;
    let (first, headers) = split_head(&head);
    if first.split_whitespace().nth(1) == Some(PICKER_PATH) {
        let answer = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/javascript; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{PICKER}",
            PICKER.len()
        );
        return client.write_all(answer.as_bytes()).await;
    }
    let upgrade = header(&headers, "upgrade").is_some();
    let mut server = TcpStream::connect((host.as_str(), port)).await?;
    server.write_all(&join_head(&first, &upstream_request(&headers, &host, port, upgrade))).await?;
    server.write_all(&rest).await?;
    if upgrade {
        tokio::io::copy_bidirectional(&mut client, &mut server).await?;
        return Ok(());
    }
    // A request body still coming goes on to the server while its answer is read.
    let (mut client_in, mut client_out) = client.into_split();
    let (mut server_in, mut server_out) = server.into_split();
    let sending = tauri::async_runtime::spawn(async move {
        let _ = tokio::io::copy(&mut client_in, &mut server_out).await;
    });
    let mut answer = Vec::new();
    server_in.read_to_end(&mut answer).await?;
    sending.abort();
    let Some(end) = answer.windows(4).position(|w| w == b"\r\n\r\n") else {
        return client_out.write_all(&answer).await;
    };
    let (first, mut headers) = split_head(&String::from_utf8_lossy(&answer[..end]));
    let body = &answer[end + 4..];
    let page = header(&headers, "content-type").is_some_and(|t| t.to_ascii_lowercase().starts_with("text/html"))
        && first.split_whitespace().nth(1) == Some("200")
        && header(&headers, "content-encoding").is_none_or(|e| e.eq_ignore_ascii_case("identity"));
    if !page {
        return client_out.write_all(&answer).await;
    }
    let chunked = header(&headers, "transfer-encoding").is_some_and(|t| t.to_ascii_lowercase().contains("chunked"));
    let body = if chunked { unchunk(body) } else { body.to_vec() };
    let html = with_picker(&String::from_utf8_lossy(&body));
    headers.retain(|(k, _)| {
        let k = k.to_ascii_lowercase();
        !["content-length", "transfer-encoding", "connection", "keep-alive"].contains(&k.as_str())
    });
    headers.push(("Content-Length".into(), html.len().to_string()));
    headers.push(("Connection".into(), "close".into()));
    client_out.write_all(&join_head(&first, &headers)).await?;
    client_out.write_all(html.as_bytes()).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::async_runtime::{block_on, spawn};

    /// A dev server that answers each connection with `answer`, and says what it was asked.
    async fn server(answer: &'static str) -> (u16, tokio::sync::mpsc::UnboundedReceiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let (tell, heard) = tokio::sync::mpsc::unbounded_channel();
        spawn(async move {
            while let Ok((mut s, _)) = listener.accept().await {
                let (head, _) = read_head(&mut s).await.unwrap();
                tell.send(head).unwrap();
                s.write_all(answer.as_bytes()).await.unwrap();
            }
        });
        (port, heard)
    }

    async fn get(port: u16, path: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let req = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAccept-Encoding: gzip\r\nConnection: keep-alive\r\n\r\n");
        s.write_all(req.as_bytes()).await.unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).await.unwrap();
        out
    }

    #[test]
    fn adds_the_picker_to_a_page_and_passes_the_rest_through() {
        block_on(async {
            let (dev, mut heard) = server(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nTransfer-Encoding: chunked\r\n\r\n10\r\n<html><head></he\r\n11\r\nad><body>Hi</body\r\n1\r\n>\r\n0\r\n\r\n",
            )
            .await;
            let proxies = Proxies::default();
            let port = start(&proxies, &format!("http://localhost:{dev}")).await.unwrap();
            // The same server reuses its proxy.
            assert_eq!(start(&proxies, &format!("http://localhost:{dev}/about")).await.unwrap(), port);

            let page = get(port, "/").await;
            let body = page.split("\r\n\r\n").nth(1).unwrap();
            assert_eq!(body, "<html><head><script src=\"/__shoji/pick.js\" defer></script></head><body>Hi</body>");
            assert!(page.contains(&format!("Content-Length: {}", body.len())));
            assert!(!page.to_ascii_lowercase().contains("transfer-encoding"));
            // The server was asked as itself, for an unzipped page, on a connection that closes.
            let asked = heard.recv().await.unwrap();
            assert!(asked.contains(&format!("Host: localhost:{dev}")));
            assert!(asked.contains("Accept-Encoding: identity"));
            assert!(asked.contains("Connection: close"));
            assert!(!asked.contains("gzip"));

            let picker = get(port, "/__shoji/pick.js").await;
            assert!(picker.contains("text/javascript"));
            assert!(picker.contains("window.__shojiPick"));
        });
    }

    #[test]
    fn leaves_everything_but_pages_as_it_was() {
        block_on(async {
            let (dev, _heard) = server("HTTP/1.1 200 OK\r\nContent-Type: application/javascript\r\nContent-Length: 9\r\n\r\nlet a = 1").await;
            let port = start(&Proxies::default(), &format!("http://127.0.0.1:{dev}")).await.unwrap();
            let script = get(port, "/main.js").await;
            assert!(script.ends_with("\r\n\r\nlet a = 1"));
            assert!(!script.contains("pick.js"));
        });
    }

    #[test]
    fn proxies_only_a_dev_server_on_this_computer() {
        assert_eq!(local_target("http://localhost:5173/x").unwrap(), ("localhost".into(), 5173));
        assert_eq!(local_target("http://127.0.0.1").unwrap(), ("127.0.0.1".into(), 80));
        assert!(local_target("https://example.com").is_err());
        assert!(local_target("http://192.168.1.4:3000").is_err());
        assert!(local_target("file:///etc/passwd").is_err());
        assert_eq!(with_picker("<p>no head</p>"), "<script src=\"/__shoji/pick.js\" defer></script><p>no head</p>");
    }
}
