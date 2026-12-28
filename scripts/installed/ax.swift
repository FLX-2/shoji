// Reads and presses a Mac app's window the way VoiceOver does, since a WebKit window has no port to drive it by.
//   ax <app name> text            every word in the window, a line each
//   ax <app name> press <name>    presses the first enabled button whose name is, or starts with, <name>
//   ax <app name> drawn <picture> whether a picture of the screen has more in its middle than a bare window
import AppKit
import ApplicationServices

let args = CommandLine.arguments
guard let app = NSWorkspace.shared.runningApplications.first(where: { $0.localizedName == args[1] && $0.activationPolicy == .regular }) else {
  print("not running"); exit(3)
}
if !AXIsProcessTrusted() { print("not trusted"); exit(4) }

func value(_ element: AXUIElement, _ name: String) -> AnyObject? {
  var out: CFTypeRef?
  return AXUIElementCopyAttributeValue(element, name as CFString, &out) == .success ? out : nil
}
func words(_ element: AXUIElement, _ names: [String]) -> [String] {
  names.compactMap { value(element, $0) as? String }.filter { !$0.isEmpty }
}
func walk(_ element: AXUIElement, _ depth: Int, _ visit: (AXUIElement, String) -> Bool) -> Bool {
  if depth > 90 { return false }
  if visit(element, value(element, "AXRole") as? String ?? "") { return true }
  for child in value(element, "AXChildren") as? [AXUIElement] ?? [] where walk(child, depth + 1, visit) { return true }
  return false
}
/// A button's name: its own, or the words inside it.
func name(_ element: AXUIElement) -> [String] {
  var found = words(element, ["AXTitle", "AXDescription"])
  if found.isEmpty {
    var inside: [String] = []
    _ = walk(element, 80) { e, role in if role == "AXStaticText" { inside += words(e, ["AXValue"]) }; return false }
    found = [inside.joined(separator: " ")]
  }
  return found
}

// Only the windows. Asking for the menus too makes macOS look up every app that can share, which on a new machine can
// keep the app from answering for minutes.
let windows = value(AXUIElementCreateApplication(app.processIdentifier), "AXWindows") as? [AXUIElement] ?? []
func walkAll(_ visit: (AXUIElement, String) -> Bool) -> Bool { windows.contains { walk($0, 0, visit) } }
if args[2] == "drawn" {
  guard let picture = NSBitmapImageRep(data: try Data(contentsOf: URL(fileURLWithPath: args[3]))) else { print("no picture"); exit(6) }
  var colours = Set<String>()
  for x in stride(from: picture.pixelsWide / 4, to: picture.pixelsWide * 3 / 4, by: 3) {
    for y in stride(from: picture.pixelsHigh / 6, to: picture.pixelsHigh * 3 / 4, by: 3) {
      if let c = picture.colorAt(x: x, y: y) { colours.insert("\(Int(c.redComponent * 255)) \(Int(c.greenComponent * 255)) \(Int(c.blueComponent * 255))") }
    }
  }
  print("\(colours.count) colours"); exit(colours.count > 40 ? 0 : 7)
} else if args[2] == "text" {
  _ = walkAll { e, role in
    if role == "AXStaticText" { words(e, ["AXValue"]).forEach { print($0) } }
    if role == "AXButton" { print("[" + name(e).joined(separator: " / ") + "]") }
    return false
  }
} else {
  for exact in [true, false] {
    let pressed = walkAll { e, role in
      guard ["AXButton", "AXLink", "AXPopUpButton", "AXMenuItem"].contains(role), value(e, "AXEnabled") as? Bool ?? true else { return false }
      guard name(e).contains(where: { exact ? $0 == args[3] : $0.hasPrefix(args[3]) }) else { return false }
      return AXUIElementPerformAction(e, "AXPress" as CFString) == .success
    }
    if pressed { print("pressed"); exit(0) }
  }
  print("no such button"); exit(5)
}
