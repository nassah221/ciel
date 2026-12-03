#!/usr/bin/env swift
import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

guard CommandLine.arguments.count == 3 else {
    fputs("Usage: lift-subject.swift <input> <output.png>\n", stderr)
    exit(1)
}

let inputURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2])

guard let ciImage = CIImage(contentsOf: inputURL) else {
    fputs("Failed to load input image: \(inputURL.path)\n", stderr)
    exit(1)
}

let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(ciImage: ciImage, options: [:])

do {
    try handler.perform([request])
    guard let result = request.results?.first else {
        fputs("No foreground subject detected in: \(inputURL.path)\n", stderr)
        exit(1)
    }

    let maskedBuffer = try result.generateMaskedImage(
        ofInstances: result.allInstances,
        from: handler,
        croppedToInstancesExtent: false
    )
    let maskedCI = CIImage(cvPixelBuffer: maskedBuffer)
    let context = CIContext()
    guard let cgImage = context.createCGImage(maskedCI, from: maskedCI.extent) else {
        fputs("Failed to render CGImage from masked buffer\n", stderr)
        exit(1)
    }

    guard let dest = CGImageDestinationCreateWithURL(
        outputURL as CFURL,
        UTType.png.identifier as CFString,
        1,
        nil
    ) else {
        fputs("Failed to create PNG destination: \(outputURL.path)\n", stderr)
        exit(1)
    }
    CGImageDestinationAddImage(dest, cgImage, nil)
    guard CGImageDestinationFinalize(dest) else {
        fputs("Failed to write PNG: \(outputURL.path)\n", stderr)
        exit(1)
    }
} catch {
    fputs("Vision error: \(error)\n", stderr)
    exit(1)
}
