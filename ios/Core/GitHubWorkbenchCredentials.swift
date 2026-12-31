import Foundation
#if canImport(Security)
import Security
#endif

/// Separate Keychain record, never reuses MCP or Siri credentials.
enum GitHubWorkbenchCredentials {
    private static let service = "org.solar.dialogue"
    private static let account = "github-workbench-pat-v1"
    private static let lock = NSLock()
    #if canImport(Security)
    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account,
         kSecAttrSynchronizable as String: false]
    }
    static func save(_ value: String) throws {
        lock.lock(); defer { lock.unlock() }
        let bytes = try JSONEncoder().encode(value)
        let updates = [kSecValueData as String: bytes]
        let update = SecItemUpdate(query as CFDictionary, updates as CFDictionary)
        if update == errSecSuccess { return }
        guard update == errSecItemNotFound else { throw GitHubWorkbenchError.credential }
        var item = query
        item[kSecValueData as String] = bytes
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let add = SecItemAdd(item as CFDictionary, nil)
        if add == errSecDuplicateItem {
            guard SecItemUpdate(query as CFDictionary, updates as CFDictionary) == errSecSuccess else { throw GitHubWorkbenchError.credential }
        } else if add != errSecSuccess { throw GitHubWorkbenchError.credential }
    }
    static func load() throws -> String {
        lock.lock(); defer { lock.unlock() }
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &result)
        if status == errSecItemNotFound { return "" }
        guard status == errSecSuccess, let bytes = result as? Data,
              let value = try? JSONDecoder().decode(String.self, from: bytes) else { throw GitHubWorkbenchError.credential }
        return value
    }
    static func clear() throws {
        lock.lock(); defer { lock.unlock() }
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw GitHubWorkbenchError.credential }
    }
    #else
    static func save(_ value: String) throws { throw GitHubWorkbenchError.credential }
    static func load() throws -> String { throw GitHubWorkbenchError.credential }
    static func clear() throws { throw GitHubWorkbenchError.credential }
    #endif
}
