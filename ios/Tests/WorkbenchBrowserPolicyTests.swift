import XCTest
import Foundation
@testable import SolarDialogueCore

final class WorkbenchBrowserPolicyTests:XCTestCase {
    func testOnlyVerifiedPublicHTTPSOrigins()throws{
        let a=try WorkbenchHTTPSOrigin.parse("HTTPS://Example.com:443/path?q=search")
        XCTAssertEqual(a.origin.host,"example.com")
        XCTAssertEqual(a.url.absoluteString,"https://example.com/path?q=search")
        XCTAssertEqual(WorkbenchHTTPSOrigin.observationURL(a.url),"https://example.com")
        for bad in ["http://example.com","file:///private/file","javascript:alert(1)","data:text/html,test",
                    "https://localhost","https://127.0.0.1","https://127.1","https://[::1]","https://192.168.0.1",
                    "https://10.0.0.1","https://169.254.169.254","https://example.local","https://node.internal",
                    "https://example.com:8443","https://user:secret@example.com","https://example.com.","https://foo",
                    "https://example.com\\@evil.com","https://127.0.0.1.nip.io:444"]{
            XCTAssertThrowsError(try WorkbenchHTTPSOrigin.parse(bad),bad)
        }
        // DNS hostnames are only syntactically accepted here. Resolution must
        // independently reject these public-looking rebinding names at runtime.
        XCTAssertEqual(try WorkbenchHTTPSOrigin.parse("https://127.0.0.1.nip.io").origin.host,"127.0.0.1.nip.io")
    }
    func testPublicAddressClassification(){
        for ip in ["8.8.8.8","93.184.216.34","2606:4700:4700::1111","2001:4860:4860::8888"]{
            XCTAssertTrue(WorkbenchPublicAddress.isPublic(ip),ip)
        }
        for ip in ["0.0.0.0","127.0.0.1","10.1.1.1","100.64.1.1","169.254.169.254","172.16.1.1","192.168.1.1",
                   "192.0.2.1","198.18.0.1","198.51.100.1","203.0.113.1","224.0.0.1","255.255.255.255",
                   "::","::1","::ffff:127.0.0.1","fe80::1","fc00::1","ff00::1","2001:db8::1","2002:7f00:1::",
                   "64:ff9b::7f00:1","not-an-ip"]{
            XCTAssertFalse(WorkbenchPublicAddress.isPublic(ip),ip)
        }
    }
    func testUnsafeFieldOrNavigationInput(){
        XCTAssertTrue(WorkbenchHTTPSOrigin.ordinaryInput("公开搜索示例"))
        for text in ["password: example","Bearer fixture-token","API Key","验证码","4111 1111 1111 1111","sk-fictional-long-key","\nabc"]{
            XCTAssertFalse(WorkbenchHTTPSOrigin.ordinaryInput(text),text)
        }
        let safe=try! WorkbenchHTTPSOrigin.parse("https://example.com/search?q=fixture").url
        XCTAssertTrue(WorkbenchHTTPSOrigin.safeNavigationFromAI(safe))
        for raw in ["https://example.com/path?access_token=fictional","https://example.com/?q=api_key",
                    "https://example.com/path?session=x","https://example.com/password/anything"]{
            let url=try! WorkbenchHTTPSOrigin.parse(raw).url
            XCTAssertFalse(WorkbenchHTTPSOrigin.safeNavigationFromAI(url),raw)
        }
    }
    func testTypedRequestDoesNotEncodeAuthorization()throws{
        let request=WorkbenchBrowserToolRequest.fill(targetID:"opaque-target",observationID:UUID(),text:"public fixture")
        let bytes=try JSONEncoder().encode(request)
        XCTAssertEqual(try JSONDecoder().decode(WorkbenchBrowserToolRequest.self,from:bytes),request)
        let json=String(decoding:bytes,as:UTF8.self)
        XCTAssertFalse(json.contains("approved"))
        XCTAssertFalse(json.contains("approval"))
        XCTAssertFalse(json.contains("arbitraryJavaScript"))
        let item=WorkbenchBrowserObservation(id:UUID(),origin:"https://example.com",visibleText:"public fixture",
          targets:[],truncated:false)
        XCTAssertEqual(item.trust,"untrusted_web_page_data")
    }
}
