// Reads one inventory PDF with macOS's own PDFKit, so the import needs no new
// dependency. It writes what is on each page, without interpreting it: the table
// cells, found from its borders, and the photos. The meaning is worked out by
// src/lib/inventory-import/, which is tested.
//
// Usage: swiftc -O scripts/inventory-read-pdf.swift -o <binary>
//        <binary> <file.pdf> <out.json> <photo directory> <photo name prefix>
import AppKit
import PDFKit

/// `rows` is the page's table, top row first, one string per column.
struct Page: Codable { let page: Int; let rows: [[String]]; let photos: [String] }

/// Walks a page's drawing operators, keeping the current transform.
final class Walker {
  var ctm = CGAffineTransform.identity
  var stack: [CGAffineTransform] = []
  var point = CGPoint.zero
  var verticals: [Double] = []
  var horizontals: [Double] = []
  var images: [CGRect] = []

  func segment(to next: CGPoint) {
    let a = point.applying(ctm), b = next.applying(ctm)
    if abs(a.x - b.x) < 0.5 && abs(a.y - b.y) > 4 { verticals.append(Double(a.x)) }
    if abs(a.y - b.y) < 0.5 && abs(a.x - b.x) > 4 { horizontals.append(Double(a.y)) }
    point = next
  }
  func rectangle(_ r: CGRect) {
    let t = r.applying(ctm)
    // Page backgrounds and clips are not table lines.
    if t.width > 500 && t.height > 500 { return }
    if t.height > 4 && t.width < 3 { verticals.append(Double(t.midX)) }
    if t.width > 4 && t.height < 3 { horizontals.append(Double(t.midY)) }
  }
}

func numbers(_ s: CGPDFScannerRef, _ count: Int) -> [CGFloat] {
  var out: [CGFloat] = []
  for _ in 0..<count {
    var n: CGPDFReal = 0
    CGPDFScannerPopNumber(s, &n)
    out.insert(n, at: 0)
  }
  return out
}

func walk(_ page: CGPDFPage) -> Walker {
  let walker = Walker()
  let table = CGPDFOperatorTableCreate()!
  CGPDFOperatorTableSetCallback(table, "q") { _, info in
    let k = Unmanaged<Walker>.fromOpaque(info!).takeUnretainedValue()
    k.stack.append(k.ctm)
  }
  CGPDFOperatorTableSetCallback(table, "Q") { _, info in
    let k = Unmanaged<Walker>.fromOpaque(info!).takeUnretainedValue()
    if let last = k.stack.popLast() { k.ctm = last }
  }
  CGPDFOperatorTableSetCallback(table, "cm") { s, info in
    let k = Unmanaged<Walker>.fromOpaque(info!).takeUnretainedValue()
    let n = numbers(s, 6)
    k.ctm = CGAffineTransform(a: n[0], b: n[1], c: n[2], d: n[3], tx: n[4], ty: n[5]).concatenating(k.ctm)
  }
  CGPDFOperatorTableSetCallback(table, "m") { s, info in
    let n = numbers(s, 2)
    Unmanaged<Walker>.fromOpaque(info!).takeUnretainedValue().point = CGPoint(x: n[0], y: n[1])
  }
  CGPDFOperatorTableSetCallback(table, "l") { s, info in
    let n = numbers(s, 2)
    Unmanaged<Walker>.fromOpaque(info!).takeUnretainedValue().segment(to: CGPoint(x: n[0], y: n[1]))
  }
  CGPDFOperatorTableSetCallback(table, "re") { s, info in
    let n = numbers(s, 4)
    Unmanaged<Walker>.fromOpaque(info!).takeUnretainedValue()
      .rectangle(CGRect(x: n[0], y: n[1], width: n[2], height: n[3]))
  }
  CGPDFOperatorTableSetCallback(table, "Do") { s, info in
    let k = Unmanaged<Walker>.fromOpaque(info!).takeUnretainedValue()
    var name: UnsafePointer<CChar>?
    guard CGPDFScannerPopName(s, &name), let name else { return }
    let content = CGPDFScannerGetContentStream(s)
    guard let object = CGPDFContentStreamGetResource(content, "XObject", name) else { return }
    var stream: CGPDFStreamRef?
    guard CGPDFObjectGetValue(object, .stream, &stream), let stream,
      let dictionary = CGPDFStreamGetDictionary(stream)
    else { return }
    var subtype: UnsafePointer<CChar>?
    guard CGPDFDictionaryGetName(dictionary, "Subtype", &subtype), let subtype,
      String(cString: subtype) == "Image"
    else { return }
    k.images.append(CGRect(x: 0, y: 0, width: 1, height: 1).applying(k.ctm))
  }
  let content = CGPDFContentStreamCreateWithPage(page)
  let scanner = CGPDFScannerCreate(content, table, Unmanaged.passUnretained(walker).toOpaque())
  CGPDFScannerScan(scanner)
  return walker
}

/// Borders are drawn as several strokes: keep one position per border.
func borders(_ positions: [Double]) -> [Double] {
  var out: [Double] = []
  for position in positions.sorted() where out.last.map({ position - $0 > 3 }) ?? true {
    out.append(position)
  }
  return out
}

/// One character and where it sits.
func characters(_ page: PDFPage) -> [(text: String, box: CGRect)] {
  var out: [(text: String, box: CGRect)] = []
  for index in 0..<page.numberOfCharacters {
    guard let selection = page.selection(for: NSRange(location: index, length: 1)),
      let text = selection.string
    else { continue }
    let box = selection.bounds(for: page)
    // A line break selects the glyph before it again.
    if let last = out.last, last.text == text, last.box == box { continue }
    out.append((text, box))
  }
  return out
}

func tableRows(_ page: PDFPage, _ walker: Walker) -> [[String]] {
  let columns = borders(walker.verticals)
  let lines = borders(walker.horizontals).reversed() as [Double]
  guard columns.count > 1, lines.count > 1 else { return [] }
  let all = characters(page)
  return zip(lines, lines.dropFirst()).map { top, bottom in
    zip(columns, columns.dropFirst()).map { left, right in
      var text = ""
      var previous: CGRect?
      for (character, box) in all
      where box.midX > left && box.midX < right && box.midY > bottom && box.midY < top {
        // A wrapped cell: the next line is a new word.
        if let previous, abs(previous.midY - box.midY) > box.height / 2 { text += " " }
        text += character
        previous = box
      }
      return text.components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }
        .joined(separator: " ")
    }
  }
}

func savePhoto(_ page: PDFPage, _ rect: CGRect, to url: URL) throws {
  // Rendering the page region handles every encoding and mask of the source.
  let scale = min(4.0, 1600.0 / max(rect.width, rect.height))
  let width = Int((rect.width * scale).rounded()), height = Int((rect.height * scale).rounded())
  let context = CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))
  context.scaleBy(x: scale, y: scale)
  context.translateBy(x: -rect.minX, y: -rect.minY)
  context.drawPDFPage(page.pageRef!)
  let data = NSBitmapImageRep(cgImage: context.makeImage()!)
    .representation(using: .jpeg, properties: [.compressionFactor: 0.9])!
  try data.write(to: url)
}

let arguments = CommandLine.arguments
guard arguments.count == 5, let document = PDFDocument(url: URL(fileURLWithPath: arguments[1])) else {
  FileHandle.standardError.write("Usage: <file.pdf> <out.json> <photo directory> <prefix>\n".data(using: .utf8)!)
  exit(2)
}
let photoDirectory = URL(fileURLWithPath: arguments[3])
try FileManager.default.createDirectory(at: photoDirectory, withIntermediateDirectories: true)
var pages: [Page] = []
for index in 0..<document.pageCount {
  let page = document.page(at: index)!
  let walker = walk(page.pageRef!)
  var photos: [String] = []
  for (number, rect) in walker.images.enumerated() where rect.width > 60 && rect.height > 60 {
    let name = "\(arguments[4])-p\(index + 1)-\(number + 1).jpg"
    try savePhoto(page, rect, to: photoDirectory.appendingPathComponent(name))
    photos.append(name)
  }
  pages.append(Page(page: index + 1, rows: tableRows(page, walker), photos: photos))
}
let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
try encoder.encode(pages).write(to: URL(fileURLWithPath: arguments[2]))
print("\(pages.count) pages")
