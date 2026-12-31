import Foundation
#if canImport(Security)
import Security
#endif

enum Credentials {
    private static let service="org.solar.dialogue"
    private static let lock=NSLock()
    // Independent app key. Never read, migrate, or delete the old Siri credential.
    // A v2 installation must bind again; old v1 keys are never loaded.
    static let account="dialogue-endpoint-v2"
    private struct Encoded:Codable {let endpoint:String;let token:String}
    #if canImport(Security)
    private static var query:[String:Any] {
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:account,kSecAttrSynchronizable as String:false]
    }
    static func save(_ value:DialogueCredential)throws{
        lock.lock();defer{lock.unlock()}
        let bytes=try JSONEncoder().encode(Encoded(endpoint:value.endpoint.absoluteString,token:value.token))
        let update=SecItemUpdate(query as CFDictionary,[kSecValueData as String:bytes] as CFDictionary)
        if update==errSecSuccess{return}
        guard update==errSecItemNotFound else{throw DialogueError.credentialUnavailable}
        var item=query;item[kSecValueData as String]=bytes;item[kSecAttrAccessible as String]=kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let add=SecItemAdd(item as CFDictionary,nil)
        if add==errSecDuplicateItem{guard SecItemUpdate(query as CFDictionary,[kSecValueData as String:bytes] as CFDictionary)==errSecSuccess else{throw DialogueError.credentialUnavailable}}else if add != errSecSuccess{throw DialogueError.credentialUnavailable}
    }
    static func load()throws->DialogueCredential?{
        lock.lock();defer{lock.unlock()}
        var q=query;q[kSecReturnData as String]=true;q[kSecMatchLimit as String]=kSecMatchLimitOne
        var result:CFTypeRef?;let status=SecItemCopyMatching(q as CFDictionary,&result)
        if status==errSecItemNotFound{return nil}
        guard status==errSecSuccess,let bytes=result as? Data,let value=try? JSONDecoder().decode(Encoded.self,from:bytes) else{throw DialogueError.credentialUnavailable}
        return try DialogueCredential(endpoint:value.endpoint,token:value.token)
    }
    static func clear()throws{lock.lock();defer{lock.unlock()};let status=SecItemDelete(query as CFDictionary);guard status==errSecSuccess || status==errSecItemNotFound else{throw DialogueError.credentialUnavailable}}
    #else
    static func save(_ value:DialogueCredential)throws{throw DialogueError.credentialUnavailable}
    static func load()throws->DialogueCredential?{throw DialogueError.credentialUnavailable}
    static func clear()throws{throw DialogueError.credentialUnavailable}
    #endif
}
