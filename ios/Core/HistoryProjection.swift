import Foundation

struct HistoryRow: Identifiable, Equatable, Sendable {
    let id: UUID
    let title: String
    let summary: String
}
struct HistorySection: Identifiable, Equatable, Sendable {
    let id: String
    var items: [HistoryRow]
}
enum HistoryProjection {
    /// Input is already newest-first from HistoryStore. Group by calendar day
    /// in a single pass. Only small display summaries escape the projection.
    static func groups(_ sessions:[Dialogue],search:String,newestFirst:Bool,calendar:Calendar = .current,now:Date=Date())->[HistorySection] {
        let term=search.trimmingCharacters(in:.whitespacesAndNewlines)
        let today=calendar.startOfDay(for:now)
        let yesterday=calendar.date(byAdding:.day,value:-1,to:today)
        let format=DateFormatter();format.calendar=calendar;format.timeZone=calendar.timeZone;format.locale=Locale(identifier:"zh-CN")
        format.dateFormat="yyyy年M月d日"
        let ordered=newestFirst ? sessions:Array(sessions.reversed())
        var sections:[HistorySection]=[],positions:[Date:Int]=[:]
        for session in ordered{
            if Task.isCancelled{break}
            if !term.isEmpty && !session.title.localizedStandardContains(term) && !session.turns.contains(where:{$0.prompt.localizedStandardContains(term) || ($0.reply?.localizedStandardContains(term) ?? false)}){continue}
            let day=calendar.startOfDay(for:session.updatedAt)
            let row=HistoryRow(id:session.id,title:session.title,summary:String(session.summary.prefix(180)))
            if let i=positions[day]{sections[i].items.append(row)}
            else{
                let title=day==today ? "今天":day==yesterday ? "昨天":format.string(from:day)
                positions[day]=sections.count;sections.append(HistorySection(id:title,items:[row]))
            }
        }
        return sections
    }
}
