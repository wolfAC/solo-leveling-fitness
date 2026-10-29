// Regenerates the launcher icons (Android + iOS) from the
// 1024px masters in tool/launcher_icons/source/. Run from the Flutter
// project root (macOS, Xcode command line tools):
//
//   xcrun swift tool/launcher_icons/generate.swift
//
// Only PNGs are generated; the adaptive-icon XML, colors and iOS
// Contents.json are hand-maintained. Files whose bytes would not change are
// left untouched, so a second run reports everything "unchanged".
// See README "App icon" for the source -> output mapping.

import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let sourceDir = "tool/launcher_icons/source"
let androidRes = "android/app/src/main/res"
let iosIconSet = "ios/Runner/Assets.xcassets/AppIcon.appiconset"
let masterSize = 1024

// Android density buckets with twice their px-per-dp scale (hdpi is 1.5x),
// so every size below stays an exact integer.
let densities: [(name: String, doubleScale: Int)] = [
  ("mdpi", 2), ("hdpi", 3), ("xhdpi", 4), ("xxhdpi", 6), ("xxxhdpi", 8),
]

func px(_ dp: Int, _ doubleScale: Int) -> Int { dp * doubleScale / 2 }

func fail(_ message: String) -> Never {
  FileHandle.standardError.write(Data("error: \(message)\n".utf8))
  exit(1)
}

/// Square image as premultiplied RGBA floats (0...1), top row first, in the
/// master's own color space.
struct Bitmap {
  let size: Int
  var pixels: [Float]
  let colorSpace: CGColorSpace
}

// MARK: - Masters

enum MasterBackground { case transparent, opaque }

/// Loads a master, failing unless it is 1024x1024 RGB with the expected alpha.
func loadMaster(_ name: String, _ background: MasterBackground) -> Bitmap {
  let path = "\(sourceDir)/\(name)"
  guard FileManager.default.fileExists(atPath: path) else {
    fail("missing source master \(path) (see README, App icon)")
  }
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else { fail("cannot decode \(path)") }
  guard image.width == masterSize, image.height == masterSize else {
    fail("\(path) is \(image.width)x\(image.height), expected \(masterSize)x\(masterSize)")
  }
  guard let colorSpace = image.colorSpace, colorSpace.model == .rgb else {
    fail("\(path) is not an RGB image")
  }

  // Drawing 1:1 into a float context of the same color space converts the
  // pixel format only: no resampling, no color matching, no 8-bit rounding.
  var pixels = [Float](repeating: 0, count: masterSize * masterSize * 4)
  pixels.withUnsafeMutableBytes { buffer in
    let context = CGContext(
      data: buffer.baseAddress, width: masterSize, height: masterSize, bitsPerComponent: 32,
      bytesPerRow: masterSize * 16, space: colorSpace,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        | CGBitmapInfo.floatComponents.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
    guard let context else { fail("cannot create a float bitmap context for \(path)") }
    context.draw(image, in: CGRect(x: 0, y: 0, width: masterSize, height: masterSize))
  }

  var minAlpha: Float = 1
  for i in stride(from: 3, to: pixels.count, by: 4) where pixels[i] < minAlpha {
    minAlpha = pixels[i]
  }
  switch background {
  case .transparent where minAlpha != 0:
    fail("\(path) should have a transparent background")
  case .opaque where minAlpha != 1:
    fail("\(path) should be fully opaque")
  default:
    return Bitmap(size: masterSize, pixels: pixels, colorSpace: colorSpace)
  }
}

// MARK: - Image operations

/// Area-average (box filter) downscale on premultiplied pixels: each output
/// pixel is the exact coverage-weighted mean of the source pixels under it.
/// Unlike Lanczos/bicubic it cannot overshoot, so edges get no light or dark
/// halo, and transparent pixels never bleed color into the glyph.
func resized(_ src: Bitmap, to size: Int) -> Bitmap {
  if size == src.size { return src }
  precondition(size < src.size, "masters are only ever downscaled")

  // taps[i]: the source indices and weights averaged into output index i.
  let scale = Double(src.size) / Double(size)
  let taps: [[(index: Int, weight: Float)]] = (0..<size).map { i in
    let start = Double(i) * scale
    let end = Double(i + 1) * scale
    return (Int(start)..<min(Int(end.rounded(.up)), src.size)).compactMap { j in
      let covered = min(end, Double(j + 1)) - max(start, Double(j))
      return covered > 0 ? (j, Float(covered / scale)) : nil
    }
  }

  // Horizontal pass: src.size rows x size columns.
  var rows = [Float](repeating: 0, count: src.size * size * 4)
  src.pixels.withUnsafeBufferPointer { s in
    rows.withUnsafeMutableBufferPointer { r in
      for y in 0..<src.size {
        for x in 0..<size {
          let o = (y * size + x) * 4
          for (j, w) in taps[x] {
            let i = (y * src.size + j) * 4
            r[o] += s[i] * w; r[o + 1] += s[i + 1] * w
            r[o + 2] += s[i + 2] * w; r[o + 3] += s[i + 3] * w
          }
        }
      }
    }
  }

  // Vertical pass: size rows x size columns.
  var out = [Float](repeating: 0, count: size * size * 4)
  rows.withUnsafeBufferPointer { r in
    out.withUnsafeMutableBufferPointer { o in
      for y in 0..<size {
        for (j, w) in taps[y] {
          for k in 0..<(size * 4) { o[y * size * 4 + k] += r[j * size * 4 + k] * w }
        }
      }
    }
  }
  return Bitmap(size: size, pixels: out, colorSpace: src.colorSpace)
}

/// Clips to the inscribed circle; edge pixels get their exact fractional
/// coverage (16x16 supersampled) for an antialiased boundary.
func circleMasked(_ src: Bitmap) -> Bitmap {
  var out = src
  let radius = Double(src.size) / 2
  let samples = 16
  for y in 0..<src.size {
    for x in 0..<src.size {
      let dx = Double(x) + 0.5 - radius
      let dy = Double(y) + 0.5 - radius
      let distance = (dx * dx + dy * dy).squareRoot()
      var coverage: Float
      if distance <= radius - 1 {
        continue
      } else if distance >= radius + 1 {
        coverage = 0
      } else {
        var inside = 0
        for sy in 0..<samples {
          for sx in 0..<samples {
            let px = Double(x) + (Double(sx) + 0.5) / Double(samples) - radius
            let py = Double(y) + (Double(sy) + 0.5) / Double(samples) - radius
            if px * px + py * py <= radius * radius { inside += 1 }
          }
        }
        coverage = Float(inside) / Float(samples * samples)
      }
      let o = (y * src.size + x) * 4
      for c in 0..<4 { out.pixels[o + c] *= coverage }
    }
  }
  return out
}

/// Centers [art] on a transparent [canvas]x[canvas] bitmap.
func padded(_ art: Bitmap, toCanvas canvas: Int) -> Bitmap {
  precondition((canvas - art.size) % 2 == 0, "art must center on whole pixels")
  let inset = (canvas - art.size) / 2
  var pixels = [Float](repeating: 0, count: canvas * canvas * 4)
  for y in 0..<art.size {
    let from = y * art.size * 4
    let to = ((y + inset) * canvas + inset) * 4
    pixels.replaceSubrange(to..<(to + art.size * 4), with: art.pixels[from..<(from + art.size * 4)])
  }
  return Bitmap(size: canvas, pixels: pixels, colorSpace: art.colorSpace)
}

/// Encodes as 8-bit PNG: RGB (no alpha channel) when [opaque], otherwise RGBA
/// with straight alpha, quantized once from the float pixels.
func encodePNG(_ bitmap: Bitmap, opaque: Bool = false) -> Data {
  func quantize(_ v: Float) -> UInt8 { UInt8(max(0, min(255, (v * 255).rounded()))) }
  var bytes = [UInt8](repeating: 0, count: bitmap.size * bitmap.size * 4)
  for i in stride(from: 0, to: bytes.count, by: 4) {
    let alpha = bitmap.pixels[i + 3]
    if opaque {
      precondition(alpha > 0.999, "opaque output has a transparent pixel")
      for c in 0..<3 { bytes[i + c] = quantize(bitmap.pixels[i + c] / alpha) }
      bytes[i + 3] = 255
    } else if quantize(alpha) > 0 {
      for c in 0..<3 { bytes[i + c] = quantize(bitmap.pixels[i + c] / alpha) }
      bytes[i + 3] = quantize(alpha)
    }
  }

  let alphaInfo: CGImageAlphaInfo = opaque ? .noneSkipLast : .last
  guard
    let image = CGImage(
      width: bitmap.size, height: bitmap.size, bitsPerComponent: 8, bitsPerPixel: 32,
      bytesPerRow: bitmap.size * 4, space: bitmap.colorSpace,
      bitmapInfo: CGBitmapInfo(rawValue: alphaInfo.rawValue),
      provider: CGDataProvider(data: Data(bytes) as CFData)!, decode: nil,
      shouldInterpolate: false, intent: .defaultIntent)
  else { fail("cannot build a \(bitmap.size)px image") }

  let data = NSMutableData()
  guard
    let destination = CGImageDestinationCreateWithData(
      data as CFMutableData, UTType.png.identifier as CFString, 1, nil)
  else { fail("cannot create PNG encoder") }
  CGImageDestinationAddImage(destination, image, nil)
  guard CGImageDestinationFinalize(destination) else { fail("PNG encoding failed") }
  return data as Data
}

// MARK: - Output

var written = 0
var unchanged = 0

func writeIfChanged(_ data: Data, to path: String) {
  if FileManager.default.contents(atPath: path) == data {
    unchanged += 1
    print("unchanged  \(path)")
    return
  }
  let directory = (path as NSString).deletingLastPathComponent
  do {
    try FileManager.default.createDirectory(atPath: directory, withIntermediateDirectories: true)
    try data.write(to: URL(fileURLWithPath: path))
  } catch {
    fail("cannot write \(path): \(error)")
  }
  written += 1
  print("wrote      \(path)")
}

func copyMaster(_ name: String, to path: String) {
  guard let data = FileManager.default.contents(atPath: "\(sourceDir)/\(name)") else {
    fail("cannot read \(sourceDir)/\(name)")
  }
  writeIfChanged(data, to: path)
}

// MARK: - Main

guard FileManager.default.fileExists(atPath: androidRes),
  FileManager.default.fileExists(atPath: iosIconSet)
else { fail("run from the Flutter project root (the folder with pubspec.yaml)") }

let whiteOnBrand = loadMaster("glyph-white-on-brand.png", .opaque)
let colorOnDark = loadMaster("glyph-color-on-dark.png", .opaque)
let whiteGlyph = loadMaster("glyph-white.png", .transparent)
let colorGlyph = loadMaster("glyph-color.png", .transparent)

for (d, doubleScale) in densities {
  // Adaptive foreground: 108dp canvas; the master's full 1024 canvas maps onto
  // the 72dp visible viewport (18dp inset), matching the exported
  // composition and keeping the glyph (radius ~24.4dp) inside the 66dp safe
  // zone. Background colors live in values{,-night}/colors.xml.
  let canvas = px(108, doubleScale)
  let art = px(72, doubleScale)
  writeIfChanged(
    encodePNG(padded(resized(whiteGlyph, to: art), toCanvas: canvas)),
    to: "\(androidRes)/mipmap-\(d)/ic_launcher_foreground.png")
  writeIfChanged(
    encodePNG(padded(resized(colorGlyph, to: art), toCanvas: canvas)),
    to: "\(androidRes)/mipmap-night-\(d)/ic_launcher_foreground.png")

  // Legacy 48dp icons (only used below API 26; minSdk is 29).
  let legacy = resized(whiteOnBrand, to: px(48, doubleScale))
  writeIfChanged(encodePNG(legacy, opaque: true), to: "\(androidRes)/mipmap-\(d)/ic_launcher.png")
  writeIfChanged(
    encodePNG(circleMasked(legacy)), to: "\(androidRes)/mipmap-\(d)/ic_launcher_round.png")
}

// iOS: single 1024 universal icon per appearance; actool and the system
// derive every smaller size from it.
// Any and Dark are flattened to RGB (the App Store rejects an alpha channel);
// Tinted keeps its transparency so the system can tint by luminance.
writeIfChanged(encodePNG(whiteOnBrand, opaque: true), to: "\(iosIconSet)/AppIcon.png")
writeIfChanged(encodePNG(colorOnDark, opaque: true), to: "\(iosIconSet)/AppIcon-Dark.png")
copyMaster("glyph-white.png", to: "\(iosIconSet)/AppIcon-Tinted.png")

print("\(written) written, \(unchanged) unchanged")
