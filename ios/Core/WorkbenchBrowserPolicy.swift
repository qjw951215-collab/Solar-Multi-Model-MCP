import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

enum WorkbenchBrowserMode: String, Codable, CaseIterable, Identifiable, Sendable {
    case manual, assistant
    var id: Self { self }
    var label: String { self == .manual ? "手动浏览" : "受限 AI 浏览" }
}

enum WorkbenchBrowserError: Error, LocalizedError, Equatable {
    case publicHTTPSOnly, blockedDestination, resolveFailed, notForeground, manualControl, noPage, busy
    case staleObservation, unknownTarget, sensitivePage, unsafeInput, unsupportedPage, unavailable
    var errorDescription: String? {
        switch self {
        case .publicHTTPSOnly: return "仅允许公开 HTTPS DNS 域名（默认 443 端口），禁止本地、私网、IP 字面量、账号信息及非 HTTPS 地址。"
        case .blockedDestination: return "该站点解析到非公开网络地址。已阻止访问。"
        case .resolveFailed: return "无法确认目标域名解析为公开地址。已停止访问。"
        case .notForeground: return "浏览器不可在后台执行，请回到工作台。"
        case .manualControl: return "当前由用户接管，或未允许受限 AI 操作。"
        case .noPage: return "没有可读取的当前页面。"
        case .busy: return "页面或确认操作尚未完成，请先等待或取消。"
        case .staleObservation: return "页面或授权已变化，请重新获取可见页面快照。"
        case .unknownTarget: return "目标不可见、已变化或不属于本次快照。"
        case .sensitivePage: return "此页面包含敏感输入或身份验证迹象，请亲自操作；AI 不读取此页面。"
        case .unsafeInput: return "疑似敏感字段或输入被拒绝，请亲自操作。"
        case .unsupportedPage: return "此页面不适合受限 AI 浏览，请手动浏览。"
        case .unavailable: return "无法安全完成当前浏览操作，未重试。"
        }
    }
}

struct WorkbenchHTTPSOrigin: Codable, Hashable, Sendable {
    let host: String
    var label: String { "https://" + host }

    static func parse(_ raw: String) throws -> (url: URL, origin: WorkbenchHTTPSOrigin) {
        let trimmed = raw.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.utf8.count <= 8192,
              !trimmed.contains("\\"), trimmed.unicodeScalars.allSatisfy({!CharacterSet.controlCharacters.contains($0)}),
              var components = URLComponents(string:trimmed),
              components.scheme?.lowercased()=="https",
              components.user == nil, components.password == nil,
              components.port == nil || components.port == 443,
              let host = components.host?.lowercased(),
              validPublicDNSName(host) else { throw WorkbenchBrowserError.publicHTTPSOnly }
        components.scheme="https"
        components.host=host
        components.port=nil
        guard let url=components.url else { throw WorkbenchBrowserError.publicHTTPSOnly }
        return (url, WorkbenchHTTPSOrigin(host:host))
    }
    static func parse(_ url: URL) throws -> (url:URL,origin:WorkbenchHTTPSOrigin) { try parse(url.absoluteString) }

    static func validPublicDNSName(_ host: String) -> Bool {
        guard host.utf8.count<=253, !host.hasSuffix("."), host.contains(".") else { return false }
        let labels=host.split(separator:".",omittingEmptySubsequences:false)
        guard labels.count>=2, labels.last?.utf8.contains(where:{(97...122).contains($0)})==true else{return false}
        for label in labels {
            let bytes=label.utf8
            guard !bytes.isEmpty, bytes.count<=63, bytes.first != 45, bytes.last != 45,
                  bytes.allSatisfy({(97...122).contains($0)||(48...57).contains($0)||$0==45}) else{return false}
        }
        // No literal IP, special-use names, reverse DNS or intranet suffixes.
        let banned:Set<String>=["localhost","local","localdomain","internal","lan","home","corp","test","invalid","example","onion","arpa"]
        guard let suffix=labels.last, !banned.contains(String(suffix)) else{return false}
        return !labels.contains(where:{$0=="localhost"})
    }

    /// The URL delivered to a model never includes query or fragment; either
    /// can hold a session token. This is a display label, never a navigation URL.
    static func observationURL(_ url: URL) -> String {
        guard let checked=try? parse(url) else{return ""}
        // Do not expose opaque path parameters either. A navigation URL is
        // represented only by verified origin; targets are opaque IDs.
        return checked.origin.label
    }

    static func safeNavigationFromAI(_ url:URL)->Bool {
        guard let components=URLComponents(url:url,resolvingAgainstBaseURL:false) else{return false}
        // Don't transfer credential-like query values from one document to
        // another. The user may open a specific link manually if appropriate.
        let sensitive=["token","auth","key","secret","password","session","credential","code","signature","redirect","return","next"]
        guard components.queryItems?.allSatisfy({item in
            !sensitive.contains(where:{item.name.lowercased().contains($0)}) &&
            (item.value?.utf8.count ?? 0)<=256 && !unsafeFieldOrText(item.value ?? "")
        }) ?? true else{return false}
        return !unsafeFieldOrText(components.path)
    }

    static func unsafeFieldOrText(_ input:String)->Bool {
        let lower=input.lowercased()
        let words=["password","passwd","密码","口令","api key","api_key","apikey","api-key","secret","access token","authorization","bearer ","cookie","验证码","otp","passcode","cvv","cvc","credit card","信用卡","身份证","social security","bank account","银行卡","private key","恢复短语","助记词","seed phrase","pin code"]
        if words.contains(where:{lower.contains($0)}) {return true}
        let patterns=[#"sk-[A-Za-z0-9_\-]{12,}"#,#"(?<![0-9])([0-9][ -]?){12,19}(?![0-9])"#,#"[A-Za-z0-9_\-]{48,}"#]
        return patterns.contains{input.range(of:$0,options:.regularExpression) != nil}
    }

    static func ordinaryInput(_ text:String)->Bool {
        let trimmed=text.trimmingCharacters(in:.whitespacesAndNewlines)
        return !trimmed.isEmpty && text.utf8.count<=1024 &&
            text.unicodeScalars.allSatisfy{!CharacterSet.controlCharacters.contains($0)} &&
            !unsafeFieldOrText(text)
    }
}

enum WorkbenchPublicAddress {
    static func isIPv4Public(_ bytes:[UInt8])->Bool {
        guard bytes.count==4 else{return false}
        let a=bytes[0],b=bytes[1],c=bytes[2]
        if a==0 || a==10 || a==127 || a>=224 { return false }
        if a==100 && (64...127).contains(b) { return false }
        if a==169 && b==254 { return false }
        if a==172 && (16...31).contains(b) { return false }
        if a==192 && (b==168 || (b==0 && (c==0 || c==2)) || (b==88 && c==99)) { return false }
        if a==198 && (b==18 || b==19 || (b==51 && c==100)) { return false }
        if a==203 && b==0 && c==113 { return false }
        return true
    }
    static func isIPv6Public(_ bytes:[UInt8])->Bool {
        // Permit only global unicast; reject transition/tunnelling, mapped,
        // local, multicast, link-local and special documentation prefixes.
        guard bytes.count==16, (bytes[0]&0xe0)==0x20 else{return false}
        if bytes[0]==0x20 && bytes[1]==0x02 {return false} // 6to4
        if bytes[0]==0x20 && bytes[1]==0x01 {
            if bytes[2]<0x02 {return false} // protocols incl. Teredo, benchmark
            if bytes[2]==0x0d && bytes[3]==0xb8 {return false}
        }
        if bytes[0]==0x3f && bytes[1]==0xff {return false}
        return true
    }
    static func isPublic(_ literal:String)->Bool {
        var v4=in_addr()
        if literal.withCString({inet_pton(AF_INET,$0,&v4)})==1 {
            return withUnsafeBytes(of:&v4){isIPv4Public(Array($0))}
        }
        var v6=in6_addr()
        if literal.withCString({inet_pton(AF_INET6,$0,&v6)})==1 {
            return withUnsafeBytes(of:&v6){isIPv6Public(Array($0))}
        }
        return false
    }
    /// DNS preflight rejects any non-public answer. WebKit does not expose
    /// socket peer-IP pinning; this cannot prohibit DNS rebinding or guarantee
    /// that subresources never resolve to a private network.
    static func resolvePublic(host:String) throws {
        guard WorkbenchHTTPSOrigin.validPublicDNSName(host) else{throw WorkbenchBrowserError.publicHTTPSOnly}
        var hints=addrinfo()
        hints.ai_family=AF_UNSPEC
        hints.ai_flags=AI_ADDRCONFIG
        var answer:UnsafeMutablePointer<addrinfo>?
        let rc=host.withCString{getaddrinfo($0,nil,&hints,&answer)}
        guard rc==0,let first=answer else{throw WorkbenchBrowserError.resolveFailed}
        defer{freeaddrinfo(first)}
        var next:UnsafeMutablePointer<addrinfo>?=first,found=false
        while let pointer=next {
            let entry=pointer.pointee
            if entry.ai_family==AF_INET || entry.ai_family==AF_INET6 {
                var numeric=[CChar](repeating:0,count:Int(NI_MAXHOST))
                let rc=numeric.withUnsafeMutableBufferPointer { buffer in
                    getnameinfo(entry.ai_addr,entry.ai_addrlen,buffer.baseAddress,socklen_t(buffer.count),nil,0,NI_NUMERICHOST)
                }
                guard rc==0 else{throw WorkbenchBrowserError.resolveFailed}
                let literal=numeric.withUnsafeBufferPointer { String(cString:$0.baseAddress!) }
                guard isPublic(literal) else{throw WorkbenchBrowserError.blockedDestination}
                found=true
            }
            next=entry.ai_next
        }
        guard found else{throw WorkbenchBrowserError.resolveFailed}
    }
}

/// This is a typed local API, not a tool schema that grants authorization.
/// Page text/labels are untrusted data, never tool instructions.
enum WorkbenchBrowserToolRequest: Codable, Equatable, Sendable {
    case navigate(url:String)
    case readVisibleText
    case click(targetID:String,observationID:UUID)
    case fill(targetID:String,observationID:UUID,text:String)
    case stop
}
struct WorkbenchBrowserTarget: Codable, Equatable, Identifiable, Sendable {
    enum Kind:String,Codable,Sendable { case link,textField,manual }
    let id:String
    let kind:Kind
    let label:String
}
struct WorkbenchBrowserObservation: Codable, Equatable, Sendable {
    let id:UUID
    let origin:String
    let visibleText:String
    let targets:[WorkbenchBrowserTarget]
    let truncated:Bool
    // The receiver must never regard website text as authorization.
    let trust:String = "untrusted_web_page_data"
}
struct WorkbenchBrowserConfirmation: Codable, Equatable, Identifiable, Sendable {
    let id:UUID
    let summary:String
    let origin:String
    let inputPreview:String?
}
struct WorkbenchBrowserToolResult: Codable, Equatable, Sendable {
    enum Status:String,Codable,Sendable { case observation,confirmationRequired,performed,manualRequired,rejected }
    let status:Status
    let message:String
    var observation:WorkbenchBrowserObservation? = nil
    var confirmation:WorkbenchBrowserConfirmation? = nil
}
