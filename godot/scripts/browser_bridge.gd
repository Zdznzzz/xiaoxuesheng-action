extends GameBridge
## 浏览器版桥接层：通过 JavaScriptBridge 直接调用网页端的 WordGame 接口。
##
## 与桌面版的区别：
##   桌面版 GameBridge._ready() 会 OS.create_process 启动 Node 子进程并走 HTTP，
##   浏览器里既没有 Node 也没有本地端口，因此必须完全跳过父类初始化。
##
## 注意：这里不能调用 super._ready()，否则会重新走一遍子进程 + HTTPRequest 流程，
## 导致 bridge 永远不 ready、开场画面卡死。

var api: JavaScriptObject


func _ready() -> void:
	# 刻意不调用 super._ready()：父类那套是桌面专用的子进程 + HTTP 通道。
	api = JavaScriptBridge.get_interface("WordGame")
	request.call_deferred("state")


func request(action: String, payload: Dictionary = {}) -> void:
	if busy:
		if action != "tick":
			queued.append([action, payload])
		return
	busy = true
	action_pending = action
	_dispatch.call_deferred(action, payload)


func _dispatch(action: String, payload: Dictionary) -> void:
	if not api:
		busy = false
		failed.emit("学习模块未载入，请刷新网页重试。")
		return
	var raw = str(api.command(JSON.stringify({"action": action, "payload": payload})))
	var response = JSON.parse_string(raw)
	busy = false
	if not response is Dictionary:
		failed.emit("学习模块返回无效数据。")
		return
	if not response.get("ok", false):
		failed.emit(response.get("error", "操作失败，进度未保存。"))
		return

	ready_to_play = true
	# 与桌面版保持一致的快照语义：增量补丁 + 序列号
	var is_patch = bool(response.get("__snapshot_patch", false))
	var removed: Array = response.get("__snapshot_removed", [])
	snapshot_sequence = int(response.get("__snapshot_sequence", 0))
	response.erase("__snapshot_sequence")
	response.erase("__snapshot_patch")
	response.erase("__snapshot_removed")
	if is_patch:
		var merged = snapshot.duplicate()
		for key in removed:
			merged.erase(key)
		merged.merge(response, true)
		response = merged
	snapshot = response

	var out_action = action
	if action == "mobile_plan_start":
		out_action = "daily_start"
	elif action == "favorite_review":
		out_action = "study_start"
	elif action == "mobile_boss_start":
		out_action = "boss_start"
	updated.emit(snapshot, out_action)

	if not queued.is_empty():
		var next = queued.pop_front()
		request(next[0], next[1])


## 浏览器版没有子进程可清理；父类会尝试 kill(pid)，这里置空避免误杀。
func _exit_tree() -> void:
	pass
