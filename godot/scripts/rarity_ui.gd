extends RefCounted
## 题目品级（GDD §7.1「白→绿→蓝→紫→金→红」）的展示层。
##
## 数据链路（已存在，本模块只读不写）：
##   data/packs/*.json 的 rarity
##     → bridge/packs.mjs:107  `rarity: question.rarity ?? 'green'`
##       → session.mjs 词记录（pool / word）
##         → snapshot().word / data.word
##
## 因此本模块不引入任何新字段、不改判题、不参与数值计算，
## 只负责「rarity 字符串 → 颜色 / 名称」的映射与一枚徽章的绘制。
##
## 品级顺序即高低，rank() 供后续「物资掉落」按品级比较使用；
## 但掉落逻辑尚未实现，本模块当前不产生任何游戏内数值影响。

const T=preload("res://scripts/design_tokens.gd")

## 顺序即品级由低到高。索引用于比较，不要随意调整。
const TIERS=["white","green","blue","purple","gold","red"]

## 颜色尽量复用 design_tokens 已有色值，保证与现有 UI 同一套视觉语言。
const COLORS={
	"white":Color("e8ece6"),
	"green":Color("8effb0"),
	"blue":Color("98bcc8"),
	"purple":Color("b7a4e0"),
	"gold":Color("f0d99f"),
	"red":Color("ff6b5a"),
}

const NAMES={"white":"白","green":"绿","blue":"蓝","purple":"紫","gold":"金","red":"红"}

## 括号里的解释，让 8–10 岁的孩子不用问家长就能看懂「颜色代表什么」。
const NOTES={
	"white":"已熟练",
	"green":"常规题",
	"blue":"核心题",
	"purple":"易错题",
	"gold":"错题重做",
	"red":"总监综合",
}

## 题包题都有 questionType，缺少 rarity 时与 packs.mjs 的默认值保持一致。
const DEFAULT_RARITY="green"

static func valid(rarity: String) -> bool:
	return COLORS.has(rarity)

static func color(rarity: String) -> Color:
	return COLORS.get(rarity, T.MUTED)

static func name(rarity: String) -> String:
	return NAMES.get(rarity, "")

## 品级序号（0 = 白，5 = 红）；未知返回 -1。
static func rank(rarity: String) -> int:
	return TIERS.find(rarity)

## "紫 · 易错题"
static func label(rarity: String) -> String:
	if not valid(rarity): return ""
	return "%s · %s" % [NAMES[rarity], NOTES[rarity]]

## 当前题的品级。
## 优先取题目对象上的 rarity；选择题的 choice 对象由 createPackChoice 构造时
## 不带 rarity，所以回落到 data.word（快照里始终是完整词记录）。
## 自编练习册（custom-book.mjs）不产生 rarity，此时返回空串 → 不画徽章。
static func current(h) -> String:
	var q=h.data.get("choice")
	if q is Dictionary:
		var from_choice=str(q.get("rarity",""))
		if valid(from_choice): return from_choice
	var w=h.data.get("word")
	if w is Dictionary:
		var from_word=str(w.get("rarity",""))
		if valid(from_word): return from_word
	return ""

## 画一枚「色块 + 品级名」徽章。
## rect.height 同时作为色块边长，保证方块的文字对齐。
static func badge(h,rarity:String,rect:Rect2) -> void:
	if not valid(rarity): return
	var tint=color(rarity)
	var side=rect.size.y
	h.draw_rect(Rect2(rect.position,Vector2(side,side)),tint)
	var text_box=Rect2(rect.position+Vector2(side+7,0),Vector2(rect.size.x-side-7,side))
	h.text_in_box(label(rarity),text_box,13,tint,text_box.size.x)
