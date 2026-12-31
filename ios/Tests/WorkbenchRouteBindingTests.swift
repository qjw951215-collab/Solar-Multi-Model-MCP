import Foundation
import XCTest
@testable import SolarDialogueCore

private final class RouteGate: @unchecked Sendable {
    private let lock = NSLock()
    private var active = true
    func check() -> Bool { lock.lock(); defer { lock.unlock() }; return active }
    func invalidate() { lock.lock(); defer { lock.unlock() }; active = false }
}
private actor RouteFixture: WorkbenchModel {
    let during: @Sendable () -> Void
    var calls = 0
    init(during: @escaping @Sendable () -> Void = {}) { self.during = during }
    func plan(_ request: String) async throws -> String { calls += 1; during(); return request }
    func count() -> Int { calls }
}
final class WorkbenchRouteBindingTests: XCTestCase {
    func testSelectionChangeBeforeCallNeverDispatches() async throws {
        let gate = RouteGate(), model = RouteFixture()
        let route = WorkbenchRouteBinding(model: model, current: { gate.check() })
        gate.invalidate()
        do { _ = try await route.plan("test"); XCTFail("stale route") } catch {}
        let count = await model.count()
        XCTAssertEqual(count, 0)
    }
    func testSelectionChangeDuringCallDiscardsReplyWithoutRetry() async throws {
        let gate = RouteGate(), model = RouteFixture(during: { gate.invalidate() })
        let route = WorkbenchRouteBinding(model: model, current: { gate.check() })
        do { _ = try await route.plan("test"); XCTFail("stale reply") } catch {}
        let count = await model.count()
        XCTAssertEqual(count, 1)
    }
    func testUnchangedSelectionCallsModelOnce() async throws {
        let gate = RouteGate(), model = RouteFixture()
        let route = WorkbenchRouteBinding(model: model, current: { gate.check() })
        let result = try await route.plan("test")
        XCTAssertEqual(result, "test")
        let count = await model.count()
        XCTAssertEqual(count, 1)
    }
}
