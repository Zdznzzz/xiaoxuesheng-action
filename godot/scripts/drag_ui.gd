extends RefCounted
## 拖拽答题 UI（题包 drag_build / drag_sort 题专用）。
##
## drag_build：按槽位拼装（如 声母+韵母+声调）
## drag_sort ：给素材排序（如 笔画笔顺）
##
## 交互设计（需求文档 §4.1「零输入门槛」）：
##   - 只用点选，不做真正的拖拽手势：先点素材、再点槽位即可放入
##     （低龄操作更稳，且触屏与鼠标行为一致）
##   - 点已放入的槽位可取出
##   - 全部槽位填满后才允许提交
##
## 判题在 bridge 侧（session.mjs 的 choose 分支，p.placement）。

const T = preload("res://scripts/design_tokens.gd")
const SkillBar = preload("res://scripts/skill_bar.gd")
const Rarity = preload("res://scripts/rarity_ui.gd")

static func active(h) -> bool:
	if not (h.data.get("choice") is Dictionary):
		return false
	if h.data.get("chanting", false):
		return false
	return str(h.data.choice.get("inputMode", "")) == "drag"

static func locked(h) -> bool:
	var q: Dictionary = h.data.choice
	return bool(q.answered) or h.data.get("paused", false) or h.data.get("stopped", false)

static func is_build(h) -> bool:
	return str(h.data.choice.get("mode", "")) == "drag_build"

## 当前 placement（build 是定长 null 数组，sort 是变长数组）
static func placement(h) -> Array:
	var q: Dictionary = h.data.choice
	var p = q.get("placement", [])
	return p if p is Array else []

## drag_build：当前选中的素材
static func sel(h) -> Dictionary:
	var q: Dictionary = h.data.choice
	var s = q.get("sel", {})
	return s if s is Dictionary else {}

## drag_sort：已放入顺序区的下标（相对 items）
static func order(h) -> Array:
	return placement(h)

## 把素材放进槽位 / 追加到顺序区
static func place(h, token: String) -> void:
	if not active(h) or locked(h):
		return
	var q: Dictionary = h.data.choice
	if is_build(h):
		var s := sel(h)
		if str(s.get("token", "")) != token:
			return
		# 找第一个空槽
		var arr := placement(h).duplicate()
		for i in arr.size():
			if arr[i] == null:
				arr[i] = str(s.get("value", ""))
				break
		q["placement"] = arr
		q["sel"] = {}
	else:
		var arr2 := placement(h).duplicate()
		# token 是 items 的下标字符串；允许移动已放入的项
		if not token.is_valid_int():
			return
		var idx := token.to_int()
		arr2.erase(idx)
		arr2.append(idx)
		q["placement"] = arr2
	h.data["choice"] = q

## drag_sort：把已放入顺序区的第 index 项向左/右移动一格。
## 点选式交互无法靠"再点一次"表达顺序，必须显式提供调序，
## 否则 items 乱序的题（实测 40/52 道）无解。
static func move(h, index: int, delta: int) -> void:
	if not active(h) or locked(h):
		return
	var q: Dictionary = h.data.choice
	var arr := placement(h).duplicate()
	var to := index + delta
	if index < 0 or index >= arr.size() or to < 0 or to >= arr.size():
		return
	var tmp = arr[to]
	arr[to] = arr[index]
	arr[index] = tmp
	q["placement"] = arr
	h.data["choice"] = q

## 从槽位取出
static func remove_at(h, index: int) -> void:
	if not active(h) or locked(h):
		return
	var q: Dictionary = h.data.choice
	var arr := placement(h).duplicate()
	if index < 0 or index >= arr.size():
		return
	if is_build(h):
		arr[index] = null
	else:
		arr.remove_at(index)
	q["placement"] = arr
	h.data["choice"] = q

## 选中某个候选素材（drag_build）
static func select(h, slot: String, value: String) -> void:
	if not active(h) or locked(h):
		return
	var q: Dictionary = h.data.choice
	q["sel"] = {"slot": slot, "value": value, "token": slot + ":" + value}
	h.data["choice"] = q

## drag_sort：尚未放入的顺序区候选
static func remaining(h) -> Array:
	var used := {}
	for v in placement(h):
		used[int(v)] = true
	var out := []
	var items: Array = h.data.choice.get("items", [])
	for i in items.size():
		if not used.has(i):
			out.append(i)
	return out

static func submit(h) -> void:
	if not active(h) or locked(h):
		return
	var q: Dictionary = h.data.choice
	var arr := placement(h)
	if is_build(h):
		for v in arr:
			if v == null:
				return
	elif arr.size() != int((h.data.choice.get("items", []) as Array).size()):
		return
	h.bridge.request("choose", {"token": q.token, "placement": arr})

static func build(h) -> void:
	if not active(h):
		return
	for child in h.ui.get_children():
		if child is Control and child.position.y >= 420 and child.position.y < 604:
			h.ui.remove_child(child)
			child.queue_free()
	h.field = null
	var is_locked := locked(h)
	var q: Dictionary = h.data.choice

	if is_build(h):
		var slots: Array = q.get("slots", [])
		# 槽位区（上半）：每个槽位一个按钮
		for i in slots.size():
			var arr := placement(h)
			var filled: bool = i < arr.size() and arr[i] != null
			var caption: String = str(arr[i]) if filled else str(slots[i])
			var rect := Rect2(648 + i * 196, 452, 188, 48)
			var b: Button = h.button(caption, rect, func(): _act(h, func(): remove_at(h, i)), filled, is_locked)
			b.name = "DragSlot_%d" % i
			b.add_theme_font_size_override("font_size", 20)
		# 候选区（下半）：按槽位分组
		var pool: Dictionary = q.get("pool", {})
		var s := sel(h)
		var y := 512
		for slot_name in slots:
			var values: Array = pool.get(str(slot_name), [])
			var x := 648
			for v in values:
				var token := str(slot_name) + ":" + str(v)
				var chosen := str(s.get("token", "")) == token
				var vb: Button = h.button(str(v), Rect2(x, y, 88, 36), func(): _act(h, func(): select(h, str(slot_name), str(v))), chosen, is_locked)
				vb.name = "DragOpt_%s_%s" % [slot_name, v]
				vb.add_theme_font_size_override("font_size", 16)
				x += 96
			y += 44
	else:
		# 顺序区：每一项 = 一个序号块 + 左移 / 右移按钮
		# 之前只有「点击移除」，没有任何调序手段，
		# 而 40/52 道题的 items 本身是乱序的，导致这类题根本无法作答。
		var arr2 := placement(h)
		var items: Array = q.get("items", [])
		for i in arr2.size():
			var idx := int(arr2[i])
			var label: String = str(items[idx]) if idx < items.size() else "?"
			var base_x := 648 + i * 100
			var rb: Button = h.button(label, Rect2(base_x, 448, 96, 44), func(): _act(h, func(): remove_at(h, i)), false, is_locked)
			rb.name = "DragSeq_%d" % i
			rb.add_theme_font_size_override("font_size", 18)
			# 调序：左移 / 右移（首尾各隐藏一个）
			var lb: Button = h.button("←", Rect2(base_x, 490, 46, 26), func(): _act(h, func(): move(h, i, -1)), false, is_locked or i == 0)
			lb.name = "DragLeft_%d" % i
			lb.add_theme_font_size_override("font_size", 14)
			var rbc: Button = h.button("→", Rect2(base_x + 50, 490, 46, 26), func(): _act(h, func(): move(h, i, 1)), false, is_locked or i >= arr2.size() - 1)
			rbc.name = "DragRight_%d" % i
			rbc.add_theme_font_size_override("font_size", 14)
		# 候选区
		var x2 := 648
		var y2 := 528
		for idx2 in remaining(h):
			var lbl: String = str(items[int(idx2)]) if int(idx2) < items.size() else "?"
			var cb: Button = h.button(lbl, Rect2(x2, y2, 92, 38), func(): _act(h, func(): place(h, str(idx2))), false, is_locked)
			cb.name = "DragPick_%d" % int(idx2)
			cb.add_theme_font_size_override("font_size", 18)
			x2 += 100
			if x2 > 1180:
				x2 = 648
				y2 += 44

	# 提交按钮
	# 提交可用性：两种题型都要判断。
	# 修复前只处理了 drag_build，drag_sort 的 ready 永远为 false，
	# 导致排序题的「提交」按钮一直是禁用态（实测截图里就是灰的）。
	var ready := false
	var arr3 := placement(h)
	if is_build(h):
		ready = arr3.size() > 0
		for v in arr3:
			if v == null:
				ready = false
	else:
		# drag_sort：所有素材都放完才允许提交
		var items_all: Array = q.get("items", [])
		ready = items_all.size() > 0 and arr3.size() >= items_all.size()
	var sb: Button = h.button("提交", Rect2(1084, 560, 148, 42), func(): submit(h), true, is_locked or not ready)
	sb.name = "DragSubmit"
	sb.add_theme_font_size_override("font_size", 18)
	# 技能栏：拖拽面板此前没有，导致这类题「没有技能」
	SkillBar.build(h, Vector2(48, 557))

## 统一入口：先改数据，再延后重建界面。
## 必须延后（call_deferred）：build() 会 queue_free 掉包括当前按钮在内的控件，
## 在 pressed 派发中销毁自身会让后续点击失效（与 numkey 同一个坑）。
static func _act(h, fn: Callable) -> void:
	fn.call()
	# 把改动写回服务端：placement 是纯客户端状态，不同步的话
	# 下次 tick 快照会用初始空数组覆盖它（实测「排好又清空」）。
	var q: Dictionary = h.data.get("choice", {}) if h.data.get("choice") is Dictionary else {}
	if not q.is_empty():
		var payload := {"token": str(q.get("token", "")), "placement": placement(h)}
		var sel_now := sel(h)
		if not sel_now.is_empty():
			payload["sel"] = sel_now
		h.bridge.request("drag_sync", payload)
	h.call_deferred("rebuild")

static func _refresh(h) -> void:
	build(h)

static func draw(h) -> void:
	if not active(h):
		return
	h.draw_rect(Rect2(32, 420, 1216, 184), T.INK)
	h.panel(Rect2(32, 420, 584, 184), T.SURFACE)
	h.panel(Rect2(632, 420, 616, 184), T.SURFACE)

	var q: Dictionary = h.data.choice
	var hint := "先点素材，再点上方槽位放入" if is_build(h) else "按顺序点选素材"
	h.text_at(hint, 48, 447, 15, T.GREEN)
	# 品级徽章：与选择题 / 数字键盘面板同一位置。
	Rarity.badge(h, Rarity.current(h), Rect2(268, 431, 196, 20))

	var status := "作答中"
	if bool(q.answered):
		status = "回答正确" if bool(q.correct) else "正确答案已标出"
	elif is_build(h):
		var s := sel(h)
		status = ("已选：" + str(s.get("value", ""))) if s.get("token", "") != "" else "未选择素材"
	h.text_at(status, 648, 428, 13, T.GREEN if not bool(q.answered) or bool(q.correct) else T.RED)

	h.wrapped(str(q.get("prompt", "")), Rect2(48, 486, 548, 56), 24, T.TEXT)

	if is_build(h):
		var arr := placement(h)
		var shown := PackedStringArray()
		for v in arr:
			shown.append("＿" if v == null else str(v))
		h.text_at(" + ".join(shown), 48, 556, 22, T.TEXT)
	else:
		var arr2 := placement(h)
		var items: Array = q.get("items", [])
		var shown2 := PackedStringArray()
		for v in arr2:
			var i2 := int(v)
			shown2.append(str(items[i2]) if i2 < items.size() else "?")
		h.text_at(" → ".join(shown2) if shown2.size() > 0 else "（尚未排列）", 48, 556, 20, T.TEXT)
