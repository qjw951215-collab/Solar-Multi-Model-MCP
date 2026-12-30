import Foundation
#if canImport(NaturalLanguage)
import NaturalLanguage
#endif

struct Turn: Codable, Identifiable, Equatable, Sendable {
    enum State: String, Codable, Sendable { case pending, completed, failed, cancelledBeforeSend, unknown }
    let id: UUID
    let createdAt: Date
    let prompt: String
    var reply: String?
    var model: String?
    var provider: String?
    var attachmentKind: String?
    var state: State
}
struct Dialogue: Codable, Identifiable, Equatable, Sendable {
    let id: UUID
    let createdAt: Date
    var updatedAt: Date
    var turns: [Turn]
    var title: String { String((turns.first?.prompt ?? "新对话").replacingOccurrences(of:"\n",with:" ").prefix(35)) }
    var summary: String { turns.last(where:{$0.reply != nil})?.reply ?? turns.last?.prompt ?? "" }
}
enum DialogueError: Error, LocalizedError, Equatable {
    case invalidEndpoint, invalidToken, notConfigured, credentialUnavailable, deviceAuthentication, serviceNotConfigured, invalidPrompt, mediaInvalid, consentRequired, invalidResponse, rejected, authentication, redirect, storage, duplicateConflict, deleted, cancelled
    var errorDescription: String? {
        switch self {
        case .invalidEndpoint: return "请填写自己的 HTTPS /api/dialogue 地址，不支持旧 Siri 地址、查询参数、账号或跳转。"
        case .invalidToken: return "APP 访问密钥必须为 64 个十六进制字符。"
        case .notConfigured: return "请在 App 的「连接设置」中配置。"
        case .deviceAuthentication: return "需要完成 Face ID 或设备密码验证，未保存连接。"
        case .serviceNotConfigured: return "Solar 服务尚未配置独立 APP 访问密钥，请检查服务器配置；未保存连接。"
        case .credentialUnavailable: return "本机 Keychain 暂不可用。请确认 App 签名与设备已解锁，然后重新配置连接；未发送请求。"
        case .invalidPrompt: return "问题必须为 1–2000 个 UTF-16 字符。"
        case .mediaInvalid: return "仅支持单个合规的 512 KiB 以内媒体，图片最长边 2048 像素。"
        case .consentRequired: return "需要明确同意发送非敏感附件。"
        case .invalidResponse: return "服务器未返回有效回答。"
        case .rejected: return "请求未完成。请检查路由、额度或服务器状态；未自动重试。"
        case .authentication: return "APP 访问密钥无效或授权撤销。请打开 App 的「连接设置」更新密钥；未重发。"
        case .redirect: return "服务器返回跳转，已拒绝转发密钥。"
        case .storage: return "无法安全读取或保存本地记录，原记录未被覆盖。"
        case .duplicateConflict: return "此轮次 UUID 已保存，不能覆盖不同内容。"
        case .deleted: return "此会话已删除，请使用新的会话 UUID。"
        case .cancelled: return "已停止等待，服务器是否已开始处理仍未知；未自动重试。"
        }
    }
}
enum PromptContext {
    static let limit=2000
    static func make(_ prompt:String,previous:[Turn]) throws -> String {
        let question=prompt.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !question.isEmpty,question.utf16.count<=limit else{throw DialogueError.invalidPrompt}
        let start="此前同一会话（仅供参考）：\n", end="\n当前问题：\n"
        var remaining=limit-question.utf16.count-start.utf16.count-end.utf16.count
        guard remaining>70 else{return question}
        var pairs:[String]=[]
        for turn in previous.filter({$0.state == .completed && $0.reply != nil && $0.attachmentKind == nil}).suffix(4).reversed() {
            let row="用户："+turn.prompt+"\n助手："+(turn.reply ?? "")+"\n"
            if row.utf16.count<=remaining {pairs.insert(row,at:0);remaining-=row.utf16.count}
            else {break}
        }
        guard !pairs.isEmpty else{return question}
        return start+pairs.joined()+end+question
    }
}
struct DialogueCredential: Sendable {
    let endpoint: URL
    let token: String
    init(endpoint raw:String, token:String) throws {
        guard let c=URLComponents(string:raw.trimmingCharacters(in:.whitespacesAndNewlines)),
              c.scheme?.lowercased()=="https",let host=c.host,!host.isEmpty,
              c.user==nil,c.password==nil,c.query==nil,c.fragment==nil,
              c.percentEncodedPath=="/api/dialogue",(c.port==nil || c.port==443),
              let u=c.url else{throw DialogueError.invalidEndpoint}
        guard token.utf8.count==64,token.utf8.allSatisfy({(48...57).contains($0)||(65...70).contains($0)||(97...102).contains($0)}) else{throw DialogueError.invalidToken}
        self.endpoint=u;self.token=token
    }
}
struct Attachment: Sendable {
    let id=UUID()
    let mimeType:String
    let data:Data
    let name:String
    var isImage:Bool {mimeType.hasPrefix("image/")}
    static let maxBytes=512*1024
    init(mimeType:String,data:Data,name:String) throws {
        let types=["image/jpeg","image/png","application/pdf","audio/mpeg","audio/mp4","audio/wav","video/mp4"]
        guard types.contains(mimeType),data.count>=8,data.count<=Self.maxBytes else{throw DialogueError.mediaInvalid}
        let bytes=[UInt8](data)
        func ascii(_ offset:Int,_ string:String)->Bool {
            let target=[UInt8](string.utf8);return offset+target.count<=bytes.count && Array(bytes[offset..<offset+target.count])==target
        }
        let valid:Bool
        switch mimeType{
        case "image/jpeg","image/png":
            if let size=Self.dimensions(bytes,mimeType),size.0>0,size.1>0,size.0<=2048,size.1<=2048{valid=true}else{valid=false}
        case "application/pdf":valid=ascii(0,"%PDF-")
        case "audio/wav":valid=ascii(0,"RIFF") && ascii(8,"WAVE")
        case "audio/mp4","video/mp4":valid=ascii(4,"ftyp")
        case "audio/mpeg":valid=ascii(0,"ID3") || (bytes[0]==255 && bytes[1]&224==224)
        default:valid=false
        }
        guard valid else{throw DialogueError.mediaInvalid}
        self.mimeType=mimeType;self.data=data;self.name=String(name.prefix(100))
    }
    static func dimensions(_ b:[UInt8],_ type:String)->(Int,Int)? {
        if type=="image/png"{
            guard b.count>=24,Array(b.prefix(8))==[137,80,78,71,13,10,26,10],Array(b[12..<16])==Array("IHDR".utf8) else{return nil}
            func n(_ i:Int)->Int{Int(b[i])*16777216+Int(b[i+1])*65536+Int(b[i+2])*256+Int(b[i+3])}
            return(n(16),n(20))
        }
        guard b.count>=8,Array(b.prefix(3))==[255,216,255] else{return nil}
        var i=2
        while i+8<b.count{
            guard b[i]==255 else{return nil}
            while i<b.count && b[i]==255{i+=1}
            guard i<b.count else{return nil};let marker=b[i];i+=1
            if marker==217 || marker==218{return nil}
            if marker==1 || (208...215).contains(marker){continue}
            guard i+2<=b.count else{return nil};let length=Int(b[i])*256+Int(b[i+1])
            guard length>=2,i+length<=b.count else{return nil}
            if [192,193,194,195,197,198,199,201,202,203,205,206,207].contains(marker),length>=8{
                return(Int(b[i+5])*256+Int(b[i+6]),Int(b[i+3])*256+Int(b[i+4]))
            }
            i+=length
        }
        return nil
    }
}


// Pure, offline speech planning. The original message remains unchanged.
struct SpeechVoiceCandidate: Equatable, Sendable {
    let identifier:String
    let language:String
    let quality:Int   // 0 default, 1 enhanced, 2 premium
    let female:Bool
}
struct SpeechSegment: Equatable, Sendable {
    let text:String
    let pauseAfter:Double
}
enum SpeechPlanner {
    static func language(_ text:String)->String {
        var han=0,latin=0,kana=0,hangul=0
        for c in text.unicodeScalars{
            switch c.value{
            case 0x3040...0x30ff,0x31f0...0x31ff:kana+=1
            case 0xac00...0xd7af,0x1100...0x11ff:hangul+=1
            case 0x3400...0x4dbf,0x4e00...0x9fff,0x20000...0x3134f:han+=1
            case 65...90,97...122:latin+=1
            default:break
            }
        }
        if kana>0{return "ja-JP"}
        if hangul>0{return "ko-KR"}
        if han>0 && han*3>=latin{return "zh-CN"}
        #if canImport(NaturalLanguage)
        let recognizer=NLLanguageRecognizer()
        recognizer.processString(text)
        if let best=recognizer.languageHypotheses(withMaximum:1).first,best.value>0.65{
            let localeByLanguage=["zh-Hans":"zh-CN","zh-Hant":"zh-TW","en":"en-US","fr":"fr-FR","de":"de-DE","es":"es-ES","it":"it-IT","pt":"pt-BR","ru":"ru-RU","ar":"ar-SA","th":"th-TH","vi":"vi-VN","ja":"ja-JP","ko":"ko-KR","id":"id-ID","hi":"hi-IN","nl":"nl-NL","tr":"tr-TR"]
            if let locale=localeByLanguage[best.key.rawValue]{return locale}
        }
        #endif
        if han>0 && latin==0{return "zh-CN"}
        return latin>0 ? "en-US":"zh-CN"
    }
    static func baseLanguage(_ locale:String)->String{
        String(locale.lowercased().split(separator:"-").first ?? "")
    }
    static func chooseVoice(_ voices:[SpeechVoiceCandidate],language:String,preferred:String?=nil)->String?{
        let matched=voices.filter{baseLanguage($0.language)==baseLanguage(language)}
        if let preferred,matched.contains(where:{$0.identifier==preferred}){return preferred}
        // Do not choose a Cantonese zh-HK voice automatically for Mandarin.
        let eligible=baseLanguage(language)=="zh" && language.lowercased() != "zh-hk" ? matched.filter{!$0.language.lowercased().hasPrefix("zh-hk")}:matched
        let women=eligible.filter{$0.female}
        let pool=women.isEmpty ? eligible:women
        return pool.sorted{
            if $0.quality != $1.quality{return $0.quality>$1.quality}
            let a=$0.language.caseInsensitiveCompare(language) == .orderedSame
            let b=$1.language.caseInsensitiveCompare(language) == .orderedSame
            if a != b{return a}
            return $0.identifier<$1.identifier
        }.first?.identifier
    }
    static func cleaned(_ original:String,language:String)->String{
        let chinese=baseLanguage(language)=="zh"
        let code=chinese ? "（代码略）":" (code omitted) "
        let link=chinese ? "链接":"link"
        var text=original
        func replace(_ pattern:String,_ replacement:String){
            guard let expression=try? NSRegularExpression(pattern:pattern) else{return}
            text=expression.stringByReplacingMatches(in:text,range:NSRange(text.startIndex...,in:text),withTemplate:replacement)
        }
        // Read link labels rather than destinations; code fences stay visible
        // on screen but do not spell out punctuation or source code.
        replace(#"(?s)\x60{3}.*?\x60{3}"#,code)
        replace(#"(?s)\x60{3}.*$"#,code)
        replace(#"!\[([^\]]*)\]\([^\s)]+(?:\s+[^)]*)?\)"#,"$1")
        replace(#"\[([^\]]+)\]\([^\s)]+(?:\s+[^)]*)?\)"#,"$1")
        replace(#"(?i)(?:https?://|www\.)[^\s<>\]\)。，！？；、]+"#,link)
        replace(#"(?m)^\s{0,3}(?:#{1,6}|>|[-+*]|[0-9]+[.)])\s+"#,"")
        replace(#"(?m)^\s*[-*_]{3,}\s*$"#,"")
        replace(#"\x60+|\*\*|__|~~"#,"")
        replace(#"(?<![\w])\*([^*\n]+)\*(?![\w])"#,"$1")
        replace(#"(?<![\w])_([^_\n]+)_(?![\w])"#,"$1")
        replace(#"(?m)^[\t ]+|[\t ]+$"#,"")
        replace(#"[\t ]{2,}"#," ")
        replace(#"\n{3,}"#,"\n\n")
        return text.trimmingCharacters(in:.whitespacesAndNewlines)
    }
    static func segments(_ text:String)->[SpeechSegment]{
        var result:[SpeechSegment]=[],buf=""
        let fullStops:Set<Character> = ["。","！","？","；","!","?",";"]
        func emit(_ pause:Double){
            let part=buf.trimmingCharacters(in:.whitespacesAndNewlines)
            if part.contains(where:{$0.isLetter || $0.isNumber}){result.append(SpeechSegment(text:part,pauseAfter:pause))}
            buf=""
        }
        let chars=Array(text)
        for i in chars.indices{
            let ch=chars[i]
            if ch=="\n"{emit(0.28);continue}
            buf.append(ch)
            let next=i+1<chars.count ? chars[i+1]:nil
            // Avoid splitting decimal points and periods inside words.
            if fullStops.contains(ch)||(ch=="."&&(next==nil || next?.isWhitespace==true)){
                if let next,fullStops.contains(next){continue}
                emit(0.20)
            }
            else if buf.count>=145 && (ch.isWhitespace || "，、：,:".contains(ch)){emit(0.12)}
            else if buf.count>=220{emit(0.10)}
        }
        emit(0.08)
        return result
    }
}
struct SpeechPlaybackTracker<ID:Hashable> {
    private(set) var pending:Set<ID> = []
    mutating func begin(_ identifiers:[ID]){pending=Set(identifiers)}
    mutating func stop(){pending.removeAll()}
    // Only the last utterance of the current generation releases playback.
    mutating func finished(_ id:ID)->Bool{
        guard pending.remove(id) != nil else{return false}
        return pending.isEmpty
    }
    mutating func cancelled(_ id:ID)->Bool{
        guard pending.contains(id) else{return false}
        stop();return true
    }
}


/// Bounded import of local media. Providers may tell us their length before reading;
/// reject an oversized or unknown-length file before allocating its contents, then
/// cap the actual read as well (files can change after the metadata check).
enum BoundedMediaFileReader {
    static let imageInputLimit=24*1024*1024
    static func read(_ url:URL,maxBytes:Int)throws->Data{
        try Task.checkCancellation()
        guard url.isFileURL,maxBytes>0,maxBytes<Int.max else{throw DialogueError.mediaInvalid}
        let values=try url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
        guard values.isRegularFile==true,values.isSymbolicLink != true,
              let size=values.fileSize,size>0,size<=maxBytes else{throw DialogueError.mediaInvalid}
        try Task.checkCancellation()
        let handle=try FileHandle(forReadingFrom:url);defer{try? handle.close()}
        // FileHandle.read(upToCount:) can return a short read before EOF.
        // Read at most one byte beyond the limit to detect file growth.
        var data=Data();data.reserveCapacity(size)
        while data.count<=maxBytes{
            try Task.checkCancellation()
            let remaining=maxBytes-data.count+1
            guard let part=try handle.read(upToCount:min(64*1024,remaining)),!part.isEmpty else{break}
            data.append(part)
        }
        try Task.checkCancellation()
        guard !data.isEmpty,data.count<=maxBytes else{throw DialogueError.mediaInvalid}
        return data
    }
}
