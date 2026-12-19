import Foundation

// Generate a workspace through the real Mac app model, never open the user's files.
func id(_ n: Int) -> UUID { UUID(uuidString: String(format:"AABBCCDD-0022-4000-8000-%012d", n))! }
func require(_ ok: Bool, _ message: String) {
    precondition(ok, message)
    print("✓", message)
}
let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory:true)
try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
var ws = Workspace()
for n in 1...10 {
    ws.tree.insert(Item(id:id(n), parent:n == 1 ? root : id(n-1), title:"设备巡检 · 第\(n)层",
                        note:n == 10 ? "拍照留档 📷\n核对 \"资产编号\" 与清单" : "", color:n%6,
                        icon:n==1 ? ProjectIcon(symbol:"desktopcomputer") : nil,
                        deadline:n == 10 ? Deadline("2028-02-29T00:05") : nil))
}
let before11 = ws
ws.tree.insert(Item(id:id(11),parent:id(10),title:"不允许的第十一层"))
require(ws == before11 && ws.tree.path(id(10)).count==10, "保留十层，拒绝十一层")
for n in 12...18 {
    ws.tree.insert(Item(id:id(n), parent:n == 16 ? id(15) : (n <= 13 ? root : id(1)),
                        title:n <= 13 ? "项目 \(n)" : "核对记录", note:"编号 \(n)",
                        done:n == 13 || n == 14, color:2,
                        icon:n == 15 ? ProjectIcon(character:"📝") : nil, deadline:n == 17 ? Deadline("2027-01-01") : nil))
}
ws.tree.pause(id(12),true)
ws.tree.reorder(id(18),relativeTo:id(2),edge:.before)
require(ws.tree.children(id(1)).map(\.id) == [18,14,2,15,17].map(id), "同层重排，已完成项保持原位")
require(ws.tree.path(id(10)) == (1...10).map(id), "重排保留整支层级")
ws.select(id(10))
ws.pins=[Pin(id:id(1), opacity:0.68,floats:true,frame:"{{40, 80}, {420, 500}}"),Pin(id:id(2))]
ws.mainFloats = true
ws.backdrop = Backdrop(theme:3,blur:2)
ws.columnWidths = [root:222, id(1):288]
ws.setHeight(156,for:id(2))
ws.hideDone = true
let original = ws
ws.discard(id(15), at:Date(timeIntervalSince1970:1_800_000_000))
require(ws.trash.count == 1 && ws.trash[0].subtree.map(\.id) == [id(16)],"回收站保留整支")
let bytes = try Storage.encode(ws)
let decoded = try Storage.decode(bytes)
require(decoded == ws, "窗口设置、截止时间及回收站读写一致")
var restored = decoded
let success = restored.restore(id(15))
require(success && restored.tree.children(id(1)) == original.tree.children(id(1)) && restored.tree[id(16)] == original.tree[id(16)],"恢复子树、图标和原顺序")
try bytes.write(to:folder.appendingPathComponent("mac-v2.json"),options:.atomic)
var v1 = Workspace(tree:Tree(items:[Item(id:id(1),title:"旧版项目")]))
v1.schema=1
let v1bytes = try Storage.encode(v1)
let migrated = try Storage.decode(v1bytes)
require(migrated.schema == 2 && migrated.tree == v1.tree,"兼容旧版 schema 1")
try v1bytes.write(to:folder.appendingPathComponent("mac-v1.json"),options:.atomic)
let invalid:[(String,[Item])] = [
    ("duplicate",[Item(id:id(1), title:"a"),Item(id:id(1), title:"b")]),
    ("cycle",[Item(id:id(1), parent:id(2), title:"a"),Item(id:id(2), parent:id(1), title:"b")]),
    ("orphan",[Item(id:id(1), parent:id(2), title:"a")]),
    ("too-deep",(1...11).map{ Item(id:id($0),parent:$0 == 1 ? root : id($0 - 1), title:"d") })]
for (name,items) in invalid {
    let bad = try Storage.encode(Workspace(tree:Tree(items:items)))
    require((try? Storage.decode(bad)) == nil,"拒绝非法数据 " + name)
    try bad.write(to:folder.appendingPathComponent("invalid-\(name).json"),options:.atomic)
}

// Read the HTTP/SQLite results through the original Mac decoder.
if CommandLine.arguments.count == 3 && CommandLine.arguments[2] == "--verify" {
    func readBack(_ name: String) throws -> Workspace {
        try Storage.decode(Data(contentsOf:folder.appendingPathComponent(name+".json")))
    }
    let older = try readBack("legacy")
    require(older == migrated,"Mac 可打开经新版转换的 schema 1")
    let sameDevice = try readBack("roundtrip")
    require(sameDevice == decoded, "原 Mac 完整读回同步数据及本机偏好")
    var peer = try readBack("peer")
    require(peer.tree == decoded.tree && peer.trash == decoded.trash,"第二个客户端拿到相同清单和回收站")
    require(peer.pins.isEmpty && peer.mainFloats == nil && peer.backdrop == nil &&
            peer.columnWidths == nil && peer.rowHeights == nil && !peer.hideDone, "第二个客户端无原 Mac 窗口设置")
    let recovered = peer.restore(id(15))
    require(recovered && peer.tree.children(id(1)) == original.tree.children(id(1))
            && peer.tree[id(16)] == original.tree[id(16)], "Mac 从另一端的回收站恢复同名事项与原顺序")
    let changed = try readBack("changed")
    require(changed.trash.isEmpty && changed.tree[id(17)]?.done == true &&
            changed.tree[id(10)]?.note == "另一端修改 📷" && changed.tree[id(10)]?.deadline == Deadline("2028-02-29T00:05"),
            "另一端恢复、完成、修改备注后原 Mac 可正确读取")
    require(changed.pins == ws.pins && changed.backdrop == ws.backdrop && changed.columnWidths == ws.columnWidths &&
            changed.mainFloats == ws.mainFloats && changed.selected == ws.selected, "另一端修改不覆盖本机窗口和选中路径")
    let restoredTree = changed.tree
    require(restoredTree.children(id(1)).map(\.id) == [18,14,2,15,17].map(id) &&
            restoredTree.path(id(10)) == (1...10).map(id) && restoredTree[id(16)]?.parent == id(15),
            "另一端恢复后十层结构、原位和整支子项保持一致")
}
