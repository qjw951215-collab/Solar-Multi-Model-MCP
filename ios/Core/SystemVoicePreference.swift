import Foundation

/// Migrate only obsolete selection preferences; never open or delete files.
/// Preserve a prior system voice choice unless an old extra pack was active.
enum SystemVoicePreference {
    static let voiceKey="solar.reader.voiceID"
    static func migrate(_ defaults:UserDefaults)->String {
        if let old=defaults.string(forKey:"solar.reader.offlinePack"),!old.isEmpty {
            defaults.removeObject(forKey:voiceKey)
        }
        defaults.removeObject(forKey:"solar.reader.offlinePack")
        defaults.removeObject(forKey:"solar.reader.taiwanFast")
        return defaults.string(forKey:voiceKey) ?? ""
    }
}
