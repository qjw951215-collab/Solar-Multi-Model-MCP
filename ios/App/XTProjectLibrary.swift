import SwiftUI

@MainActor final class XTProjectLibrary:ObservableObject {
    @Published private(set) var projects:[XTLocalProject]=[]
    @Published private(set) var revision=0
    @Published private(set) var busy=false
    @Published var failure:String?
    private let store:XTProjectStore = {
        #if DEBUG
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_WORKBENCH"]=="1"{
            return XTProjectStore(directory:FileManager.default.temporaryDirectory.appendingPathComponent("XT-project-fixture-"+UUID().uuidString))
        }
        #endif
        return .shared
    }()
    func refresh()async{
        guard !busy else{return}
        busy=true
        defer{busy=false}
        do{projects=try await store.list();revision+=1}
        catch{failure=error.localizedDescription}
    }
    func create(_ name:String){change{try await $0.create(name:name)}}
    func rename(_ id:UUID,name:String){change{try await $0.rename(id,name:name)}}
    func delete(_ id:UUID){change{try await $0.remove(id)}}
    func link(_ conversation:UUID,to project:UUID){change{try await $0.addConversation(conversation,to:project)}}
    func unlink(_ conversation:UUID,from project:UUID){change{try await $0.removeConversation(conversation,from:project)}}
    private func change(_ action:@escaping @Sendable (XTProjectStore)async throws->[XTLocalProject]){
        guard !busy else{return}
        busy=true;failure=nil
        Task{
            defer{busy=false}
            do{projects=try await action(store);revision+=1}
            catch{failure=error.localizedDescription}
        }
    }
}
