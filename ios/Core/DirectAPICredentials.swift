import Foundation
#if canImport(Security)
import Security
#endif

/// Separate Keychain record, never reuses MCP or Siri credentials.
enum DirectAPICredentials {
    private static let service = "org.solar.dialogue"
    private static let account = "direct-api-profiles-v1"
    private static let lock = NSLock()
    #if canImport(Security)
    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account,
         kSecAttrSynchronizable as String: false]
    }
    static func save(_ value: DirectAPIProfiles) throws {
        lock.lock(); defer { lock.unlock() }
        let bytes = try JSONEncoder().encode(value)
        let updates = [kSecValueData as String: bytes]
        let update = SecItemUpdate(query as CFDictionary, updates as CFDictionary)
        if update == errSecSuccess { return }
        guard update == errSecItemNotFound else { throw DialogueError.credentialUnavailable }
        var item = query
        item[kSecValueData as String] = bytes
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let add = SecItemAdd(item as CFDictionary, nil)
        if add == errSecDuplicateItem {
            guard SecItemUpdate(query as CFDictionary, updates as CFDictionary) == errSecSuccess else { throw DialogueError.credentialUnavailable }
        } else if add != errSecSuccess { throw DialogueError.credentialUnavailable }
    }
    static func load() throws -> DirectAPIProfiles {
        lock.lock(); defer { lock.unlock() }
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &result)
        if status == errSecItemNotFound { return DirectAPIProfiles() }
        guard status == errSecSuccess, let bytes = result as? Data,
              let value = try? JSONDecoder().decode(DirectAPIProfiles.self, from: bytes) else { throw DialogueError.credentialUnavailable }
        return value
    }
    static func clear() throws {
        lock.lock(); defer { lock.unlock() }
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw DialogueError.credentialUnavailable }
    }
    #else
    static func save(_ value: DirectAPIProfiles) throws { throw DialogueError.credentialUnavailable }
    static func load() throws -> DirectAPIProfiles { throw DialogueError.credentialUnavailable }
    static func clear() throws { throw DialogueError.credentialUnavailable }
    #endif
}
