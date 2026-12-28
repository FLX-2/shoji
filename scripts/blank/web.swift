// web <dist> <picture>: draws a built front end in a WebKit window with a bridge that never answers.
import AppKit
import WebKit
let dist = URL(fileURLWithPath: CommandLine.arguments[1]), picture = CommandLine.arguments[2]
class Files: NSObject, WKURLSchemeHandler {
  func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!, path = url.path == "/" ? "/index.html" : url.path
    let data = (try? Data(contentsOf: dist.appendingPathComponent(path))) ?? Data()
    let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "woff2": "font/woff2", "woff": "font/woff", "png": "image/png"]
    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": types[url.pathExtension] ?? "text/html", "Access-Control-Allow-Origin": "*"])!)
    task.didReceive(data); task.didFinish()
  }
  func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
}
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let config = WKWebViewConfiguration()
config.setURLSchemeHandler(Files(), forURLScheme: "tauri")
config.userContentController.addUserScript(WKUserScript(source: """
  window.__errors = []; addEventListener('error', e => __errors.push(String(e.message))); addEventListener('unhandledrejection', e => __errors.push('rejected ' + e.reason));
  let n = 0; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = { metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } }, transformCallback: () => ++n, unregisterCallback() {}, invoke: () => new Promise(() => {}), convertFileSrc: (x) => x };
""", injectionTime: .atDocumentStart, forMainFrameOnly: true))
let window = NSWindow(contentRect: NSRect(x: 200, y: 200, width: 1280, height: 800), styleMask: [.titled, .closable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
window.titlebarAppearsTransparent = true
window.backgroundColor = NSColor(red: 0.6, green: 0, blue: 0.6, alpha: 1)
let web = WKWebView(frame: window.contentView!.bounds, configuration: config)
web.autoresizingMask = [.width, .height]
web.setValue(false, forKey: "drawsBackground")
window.contentView!.addSubview(web)
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
web.load(URLRequest(url: URL(string: "tauri://localhost")!))
DispatchQueue.main.asyncAfter(deadline: .now() + 7) {
  web.evaluateJavaScript("JSON.stringify({ text: document.body.innerText.slice(0, 160), errors: __errors })") { value, error in
    print(value ?? error ?? "nothing")
    let shot = Process(); shot.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); shot.arguments = ["-x", picture]
    try! shot.run(); shot.waitUntilExit(); exit(0)
  }
}
app.run()
