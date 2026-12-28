// Reads and presses a Mac app's window the way VoiceOver does, since a WebKit window has no port to drive it by.
//   ax <app name> text            every word in the window, a line each
//   ax <app name> press <name>    presses the first enabled button whose name is, or starts with, <name>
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

let root = AXUIElementCreateApplication(app.processIdentifier)
if args[2] == "text" {
  _ = walk(root, 0) { e, role in
    if role == "AXMenuBar" { return false }
    if role == "AXStaticText" { words(e, ["AXValue"]).forEach { print($0) } }
    if role == "AXButton" { print("[" + name(e).joined(separator: " / ") + "]") }
    return false
  }
} else {
  for exact in [true, false] {
    let pressed = walk(root, 0) { e, role in
      guard ["AXButton", "AXLink", "AXPopUpButton", "AXMenuItem"].contains(role), value(e, "AXEnabled") as? Bool ?? true else { return false }
      guard name(e).contains(where: { exact ? $0 == args[3] : $0.hasPrefix(args[3]) }) else { return false }
      return AXUIElementPerformAction(e, "AXPress" as CFString) == .success
    }
    if pressed { print("pressed"); exit(0) }
  }
  print("no such button"); exit(5)
}
