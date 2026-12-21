extends RefCounted
## 数字键盘答题 UI（题包 calc 题专用）。
##
## 题包里的口算/竖式题没有「四选一」选项，需要玩家自己输入数字。
## 本模块只负责界面与输入，判题在 bridge 侧（session.mjs 的 choose 分支）。
##
## 设计约束（需求文档 §4.1「零输入门槛」）：
##   - 不弹系统键盘，只用屏幕上的大按钮
##   - 数字键超大，适合 8–10 岁手指
##   - 支持退格与清空，不允许输入非数字

const T = preload("res://scripts/design_tokens.gd")
const SkillBar = preload("res://scripts/skill_bar.gd")
const Rarity = preload("res://scripts/rarity_ui.gd")

## 键盘布局：3 列 × 4 行，末行是「清空 / 0 / 退格」
const KEYS := [
	"1", "2", "3",
	"4", "5", "6",
	"7", "8", "9",
	"clear", "0", "back",
]

static func active(h) -> bool:
	if not (h.data.get("choice") is Dictionary):
		return false
	if h.data.get("chanting", false):
		return false
	return str(h.data.choice.get("inputMode", "")) == "numkey"

static func locked(h) -> bool:
	var q: Dictionary = h.data.choice
	return bool(q.answered) or h.data.get("paused", false) or h.data.get("stopped", false)

## 当前已输入的数字串
static func entered(h) -> String:
	return str(h.data.choice.get("entered", ""))

## 提交：把输入的数字交给 bridge 判题
static func submit(h) -> void:
	if not (h.data.get("choice") is Dictionary):
		return
	var q: Dictionary = h.data.choice
	if str(q.get("inputMode", "")) != "numkey":
		return
	if locked(h):
		return
	var value := entered(h)
	if value == "":
		return
	h.bridge.request("choose", {"token": q.token, "value": value})

## 按下某个键
static func press(h, key: String) -> void:
	if not active(h) or locked(h):
		return
	var q: Dictionary = h.data.choice
	var value := str(q.get("entered", ""))
	match key:
		"back":
			if value.length() > 0:
				value = value.substr(0, value.length() - 1)
		"clear":
			value = ""
		_:
			# 最多 4 位，避免溢出显示
			if value.length() < 4 and key.is_valid_int():
				# 前导 0 不累积
				if value == "0":
					value = key
				else:
					value += key
	# 本地即时回显；真正的 answered 状态由 bridge 返回
	q["entered"] = value
	h.data["choice"] = q

## 键面文字
static func key_label(key: String) -> String:
	match key:
		"clear":
			return "清空"
		"back":
			return "退格"
		_:
			return key

static func build(h) -> void:
	if not active(h):
		return
	# 清掉答题区（与 choice_ui.build 保持一致的范围）
	for child in h.ui.get_children():
		if child is Control and child.position.y >= 420 and child.position.y < 604:
			h.ui.remove_child(child)
			child.queue_free()
	h.field = null
	var is_locked := locked(h)
	for i in KEYS.size():
		var key: String = KEYS[i]
		var col := i % 3
		var row := int(i / 3)
		var rect := Rect2(680 + col * 132, 438 + row * 40, 124, 34)
		var b: Button = h.button(key_label(key), rect, func(): _on_key(h, key), false, is_locked)
		b.name = "NumKey_%s" % key
		b.add_theme_font_size_override("font_size", 16 if key.length() == 1 else 13)
	# 提交按钮
	var submit_rect := Rect2(1084, 438, 148, 154)
	var sb: Button = h.button("提交", submit_rect, func(): submit(h), true, is_locked)
	sb.name = "NumKeySubmit"
	sb.add_theme_font_size_override("font_size", 20)
	# 技能栏：数字键盘面板此前没有，导致这类题「没有技能」。
	# y=566：左栏从上到下依次是 标题/题干(458..528)/输入回显(530..564)/技能栏(566..601)，
	# 原先放 557 会压住输入回显框（552..596），输入的数字被技能按钮挡住。
	SkillBar.build(h, Vector2(48, 566))

static func _on_key(h, key: String) -> void:
	press(h, key)
	# 必须延后重建：build() 会 queue_free 掉包括「刚被点击的按钮」在内的整个答题区，
	# 在 pressed 信号派发过程中销毁自身会导致后续点击全部失效（实测键盘点不动）。
	h.call_deferred("rebuild")

static func draw(h) -> void:
	if not active(h):
		return
	h.draw_rect(Rect2(32, 420, 1216, 184), T.INK)
	h.panel(Rect2(32, 420, 584, 184), T.SURFACE)
	h.panel(Rect2(632, 420, 616, 184), T.SURFACE)

	var q: Dictionary = h.data.choice
	h.text_at("算一算，用数字键盘作答", 48, 440, 15, T.GREEN)
	# 品级徽章：与选择题面板同一位置，保证三种题型视觉一致。
	Rarity.badge(h, Rarity.current(h), Rect2(268, 424, 196, 20))

	var status := "输入答案"
	if bool(q.answered):
		status = "回答正确" if bool(q.correct) else "正确答案已标出"
	h.text_at(status, 648, 428, 13, T.GREEN if not bool(q.answered) or bool(q.correct) else T.RED)

	# 题干：框高留两行空间（wrapped 会按可用高度自动降字号）。
	# 原来只有 48px（恰好一行 30px 字），长题干第二行会被裁掉；
	# wrapped() 现在也会按可用高度自动降字号，两者配合保证完整可读。
	h.wrapped(str(q.get("prompt", "")), Rect2(48, 458, 548, 70), 30, T.TEXT, 16)

	# 输入回显：大号，垂直居中于输入框
	var shown := entered(h)
	if shown == "":
		shown = "—"
	var box := Rect2(48, 530, 548, 34)
	h.draw_rect(box, T.DEEP)
	# 原先写死基线 544（框顶+4），而 draw_string 的 y 是基线：
	# 32px 字的 ascent=38，文字实际占 506..554，上沿溢出框外 34px。
	# 改用 text_in_box 按框中心自动换算基线。
	# 字号取 26：框高 34，NotoSansSC 26px 行高约 39（24px 约 36），
	# 配合 text_in_box 居中且不溢出。
	# 技能栏在 566 起（见 build），输入框 530..564 与之不再重叠。
	h.text_in_box(shown, box, 26,
		T.TEXT if not bool(q.answered) else (T.GREEN if bool(q.correct) else T.RED),
		box.size.x, false, 16)
