extends RefCounted
## 战斗技能栏（Q/E/Z/C 四键）。
##
## 为什么抽成独立模块：原先只有 choice_ui 会创建技能按钮，
## 数字键盘题（numkey）和拖拽题（drag）接管答题区后技能栏从没被创建，
## 表现为「技能有时出现、有时不出现」——完全取决于当前题型。
##
## 触发规则（统一口径，三个面板一致）：
##   Q 强化射击  需要 能量 >= 30
##   E 装甲掩护  需要 能量 >= 20
##   Z 干员战技  需要 战技未用过 且 连续命中 >= 3
##   C 短语大招  需要 能量 >= 100
##   另外：本题已作答 / 暂停 / 冷却中时，整条技能栏锁定。

const T = preload("res://scripts/design_tokens.gd")

const ACTIONS := ["surge", "ward", "tactic", "chant"]

## 各技能的解锁条件（统一判断，避免各处写法不一致）
static func unlocked(state: Dictionary, index: int) -> bool:
	var energy := int(state.get("energy", 0))
	match index:
		0: return energy >= 30
		1: return energy >= 20
		2: return not bool(state.get("tacticUsed", false)) and int(state.get("normalHits", 0)) >= 3
		3: return energy >= 100
	return false

## 整条技能栏是否可用
static func bar_locked(h, state: Dictionary) -> bool:
	if h.data.get("paused", false):
		return true
	if h.data.get("stopped", false):
		return true
	var q = h.data.get("choice", {})
	if q is Dictionary and bool(q.get("answered", false)):
		return true
	return false

## 创建技能栏。调用方负责在合适的 y 位置留出空间。
static func build(h, origin: Vector2 = Vector2(48, 557)) -> void:
	var state: Dictionary = h.state()
	var bar_locked: bool = bar_locked(h, state)
	var op = h.shown_operator()
	var labels: Array = ["Q 强化射击", "E 装甲掩护", "Z " + str(op.skill), "C 短语大招"]
	for i in ACTIONS.size():
		var action: String = ACTIONS[i]
		var locked: bool = bar_locked or not unlocked(state, i)
		var b: Button = h.button(labels[i], Rect2(origin.x + i * 106, origin.y, 98, 35),
			func(): _use(h, action), false, locked)
		b.name = ["Surge", "Ward", "Tactic", "Chant"][i]
		b.add_theme_font_size_override("font_size", 12)

static func _use(h, action: String) -> void:
	if action in ["tactic", "chant"]:
		h.bridge.request(action, {})
	else:
		h.bridge.request("prepare", {"spell": action})

## 技能栏占用的屏幕范围（供各面板避让布局）
static func rect(origin: Vector2 = Vector2(48, 557)) -> Rect2:
	return Rect2(origin, Vector2(4 * 106 - 8, 35))
