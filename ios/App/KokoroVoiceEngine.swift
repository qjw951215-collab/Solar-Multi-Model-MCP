import Foundation
import Darwin
import SherpaOnnxC

/// Fixed, user-approved Kokoro 82M v1.1-zh FP32 voice zf_001 (sherpa speaker 3).
/// Files must have been verified against the bundled pinned download manifest.
/// No network or phonemizer service is used; local Chinese/US-English lexicons only.
final class KokoroVoiceEngine: @unchecked Sendable {
    static let sampleRate: Int = 24_000
    static let speakerID: Int32 = 3
    static let maximumScalars = 200
    private let directory: URL
    private let queue = DispatchQueue(label: "org.solar.dialogue.kokoro", qos: .userInitiated)
    // Native handle and mutable state are confined to queue. Queue blocks retain self.
    private var native: OpaquePointer?
    private var closed = false

    enum Failure: LocalizedError {
        case incompletePack
        case unsupportedText
        case textTooLong
        case couldNotLoad
        case invalidAudio
        case closed
        var errorDescription: String? {
            switch self {
            case .incompletePack: return "普通话离线语音包文件不完整。"
            case .unsupportedText: return "普通话离线语音包不支持此处的文字或符号。"
            case .textTooLong: return "离线朗读分句过长。"
            case .couldNotLoad: return "无法载入普通话离线语音包。"
            case .invalidAudio: return "离线朗读未生成有效声音。"
            case .closed: return "离线语音引擎已释放。"
            }
        }
    }

    /// Lightweight init. Model I/O and ONNX generation happen on a private queue.
    init(directory: URL) { self.directory = directory }

    deinit {
        // There can be no queued/in-flight blocks when self is deinitialized.
        if let native { SherpaOnnxDestroyOfflineTts(native) }
    }

    /// One bounded sentence/segment, mono Float32 PCM @ 24 kHz.
    /// Cancellation rejects native output even if an inner ORT call hasn't reached its callback.
    func generate(text: String, speed: Float = 1.0) async throws -> [Float] {
        let cancellation = CancellationFlag()
        try Task.checkCancellation()
        let result = try await withTaskCancellationHandler(operation: {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<[Float], Error>) in
                queue.async {
                    do {
                        continuation.resume(returning: try self.generateOnQueue(
                            text: text, speed: speed, cancellation: cancellation))
                    } catch {
                        continuation.resume(throwing: error)
                    }
                }
            }
        }, onCancel: { cancellation.cancel() })
        try Task.checkCancellation()
        return result
    }

    /// Wait for outstanding native inference, then actually free the model.
    /// Use before installing/removing its files or loading another voice.
    func close() async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            queue.async {
                self.closed = true
                if let native = self.native {
                    SherpaOnnxDestroyOfflineTts(native)
                    self.native = nil
                }
                continuation.resume()
            }
        }
    }

    private func generateOnQueue(
        text: String, speed: Float, cancellation: CancellationFlag
    ) throws -> [Float] {
        try cancellation.check()
        guard !closed else { throw Failure.closed }
        if text.unicodeScalars.count > Self.maximumScalars { throw Failure.textTooLong }
        guard speed.isFinite, speed >= 0.75, speed <= 1.25 else { throw Failure.unsupportedText }
        try validateAssets()
        try validateText(text)
        try cancellation.check()

        let engine = try loadOnQueue()
        try cancellation.check()
        var config = SherpaOnnxGenerationConfig()
        config.sid = Self.speakerID
        config.speed = speed
        config.silence_scale = 0.2
        let audio = withExtendedLifetime(cancellation) {
            text.withCString { string in
                SherpaOnnxOfflineTtsGenerateWithConfig(engine, string, &config, { _, _, _, arg in
                    guard let arg else { return 0 }
                    let flag = Unmanaged<CancellationFlag>.fromOpaque(arg).takeUnretainedValue()
                    return flag.isCancelled ? 0 : 1
                }, Unmanaged.passUnretained(cancellation).toOpaque())
            }
        }
        // Sherpa may return the already synthesized prefix when callback returns zero.
        defer { if let audio { SherpaOnnxDestroyOfflineTtsGeneratedAudio(audio) } }
        try cancellation.check()
        guard let audio, audio.pointee.sample_rate == Int32(Self.sampleRate),
              audio.pointee.n > 0, audio.pointee.n <= Int32(Self.sampleRate * 90),
              let samples = audio.pointee.samples else { throw Failure.invalidAudio }
        let pcm = Array(UnsafeBufferPointer(start: samples, count: Int(audio.pointee.n)))
        guard pcm.allSatisfy({ $0.isFinite && abs($0) <= 1.05 }),
              pcm.contains(where: { abs($0) > 0.0001 }) else { throw Failure.invalidAudio }
        try cancellation.check()
        return pcm
    }

    private func loadOnQueue() throws -> OpaquePointer {
        if let native { return native }
        var strings: [UnsafeMutablePointer<CChar>] = []
        defer { strings.forEach { free($0) } }
        func c(_ value: String) throws -> UnsafePointer<CChar> {
            // sherpa uses comma-delimited lexicon and FST lists.
            guard !value.utf8.contains(0), let pointer = strdup(value) else {
                throw Failure.incompletePack
            }
            strings.append(pointer)
            return UnsafePointer(pointer)
        }
        func path(_ name: String) -> String { directory.appendingPathComponent(name).path }
        guard !directory.path.contains(",") else { throw Failure.incompletePack }
        var config = SherpaOnnxOfflineTtsConfig()
        config.model.kokoro.model = try c(path("model.onnx"))
        config.model.kokoro.voices = try c(path("voices.bin"))
        config.model.kokoro.tokens = try c(path("tokens.txt"))
        config.model.kokoro.lexicon = try c([path("lexicon-us-en.txt"), path("lexicon-zh.txt")].joined(separator: ","))
        config.model.kokoro.length_scale = 1.0
        config.model.provider = try c("cpu")
        config.model.num_threads = 2
        config.model.debug = 0
        config.max_num_sentences = 1
        config.silence_scale = 0.2
        config.rule_fsts = try c([path("phone-zh.fst"), path("date-zh.fst"), path("number-zh.fst")].joined(separator: ","))
        // Sherpa's v2.0.4 C API copies config strings during create.
        guard setenv("ORT_DISABLE_TELEMETRY","1",1)==0 else{throw Failure.couldNotLoad}
        guard let result = SherpaOnnxCreateOfflineTts(&config) else { throw Failure.couldNotLoad }
        guard SherpaOnnxOfflineTtsSampleRate(result) == Int32(Self.sampleRate),
              SherpaOnnxOfflineTtsNumSpeakers(result) > Self.speakerID else {
            SherpaOnnxDestroyOfflineTts(result)
            throw Failure.couldNotLoad
        }
        native = result
        return result
    }

    private func validateAssets() throws {
        // Check completeness before every generation. The installer independently
        // verifies SHA256 before atomic activation; do not map unverified input.
        let required: [(String, Int)] = [
            ("model.onnx", 325_561_476), ("voices.bin", 53_790_720),
            ("tokens.txt", 1_111), ("lexicon-us-en.txt", 5_956_885),
            ("lexicon-zh.txt", 2_122_145), ("phone-zh.fst", 88_630),
            ("date-zh.fst", 59_154), ("number-zh.fst", 64_482)
        ]
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]
        for (name, size) in required {
            let url = directory.appendingPathComponent(name)
            guard let info = try? url.resourceValues(forKeys: keys),
                  info.isRegularFile == true, info.isSymbolicLink != true,
                  info.fileSize == size else { throw Failure.incompletePack }
        }
    }

    private func validateText(_ text: String) throws {
        // Sherpa may silently skip unknown symbols. Prefer explicit local-system
        // voice fallback over silently reading an incomplete mixed-language answer.
        let punctuation = CharacterSet(charactersIn: "，。！？；：、…—“”‘’《》〈〉（）「」『』【】,.;:!?-\"'()")
        let whitespace = CharacterSet.whitespacesAndNewlines
        var han = Set<String>()
        var containsDigit = false
        var englishWords = Set<String>()
        var word = ""
        func finishWord() {
            if !word.isEmpty {
                englishWords.insert(word.lowercased())
                word = ""
            }
        }
        for scalar in text.unicodeScalars {
            let n = scalar.value
            if (65...90).contains(n) || (97...122).contains(n) {
                word.unicodeScalars.append(scalar)
                continue
            }
            finishWord()
            if (0x3400...0x4DBF).contains(n) || (0x4E00...0x9FFF).contains(n) ||
                (0xF900...0xFAFF).contains(n) || n == 0x3007 {
                han.insert(String(scalar))
            } else if (48...57).contains(n) {
                containsDigit = true
            } else if !punctuation.contains(scalar) && !whitespace.contains(scalar) {
                throw Failure.unsupportedText
            }
        }
        finishWord()
        guard !han.isEmpty || !englishWords.isEmpty || containsDigit else { throw Failure.unsupportedText }
        try ensureLexiconEntries(han, file: "lexicon-zh.txt")
        try ensureLexiconEntries(englishWords, file: "lexicon-us-en.txt")
    }

    private func ensureLexiconEntries(_ words: Set<String>, file: String) throws {
        guard !words.isEmpty else { return }
        // Match only words needed by the current chunk, not an additional global dictionary.
        let lexicon = try String(contentsOf: directory.appendingPathComponent(file), encoding: .utf8)
        var missing = words
        lexicon.enumerateLines { line, stop in
            if let end = line.firstIndex(where: { $0 == " " || $0 == "\t" }) {
                missing.remove(String(line[..<end]))
            }
            if missing.isEmpty { stop = true }
        }
        if !missing.isEmpty { throw Failure.unsupportedText }
    }

    private final class CancellationFlag: @unchecked Sendable {
        private let lock = NSLock()
        private var cancelled = false
        var isCancelled: Bool {
            lock.lock(); defer { lock.unlock() }
            return cancelled
        }
        func cancel() { lock.lock(); cancelled = true; lock.unlock() }
        func check() throws { if isCancelled { throw CancellationError() } }
    }
}
