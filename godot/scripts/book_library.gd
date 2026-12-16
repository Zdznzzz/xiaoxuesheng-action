extends RefCounted
const T=preload("res://scripts/design_tokens.gd")
const CARD_ORIGIN=Vector2(32,154)
const CUSTOM=preload("res://scripts/custom_book_ui.gd")
## 书目展示文案：题包自带 name/subject，无需再维护英文题包映射表。
static func book_title(book:Dictionary) -> String:
	return str(book.get("name",book.get("id","题包")))

static func book_code(book:Dictionary) -> String:
	var subject=str(book.get("subject",""))
	var grade=int(book.get("grade",0))
	var sem=int(book.get("semester",0))
	var subject_label={"chinese":"语文","math":"数学"}.get(subject,"题包")
	return "%s / %d-%d" % [subject_label,grade,sem]

static func book_note(book:Dictionary) -> String:
	var units=book.get("units",[])
	if units is Array and units.size()>0:
		return "共 %d 个战区 / %d 题，按单元推进。" % [units.size(),int(book.get("count",0))]
	return "共 %d 题。" % int(book.get("count",0))

static func open(h) -> void:
	h.book_draft={"id":h.data.bookSettings.selected,"batch":h.data.study.settings.batch,"goal":h.data.study.settings.goal,"difficulty":h.data.study.settings.get("difficulty","all"),"unit":h.data.bookSettings.get("unit",null)}
	h.book_setup_open=true;h.rebuild()

static func close(h) -> void:
	h.book_setup_open=false;h.rebuild()

static func choose(h,key:String,value) -> void:
	h.book_draft[key]=value
	# 换书目时战区回到该书的第一个战区
	if key=="id":
		var units:=units_of(h,value)
		h.book_draft["unit"]=units[0].id if units.size()>0 else null
	h.rebuild()

## 取某本题包的战区列表（英语题包没有 units，返回空）
static func units_of(h,book_id) -> Array:
	for book in h.data.books:
		if book.id==book_id:
			var u=book.get("units",[])
			return u if u is Array else []
	return []

## 战区列表，附带 seen/count 进度（来自 bridge 的 bookCatalog）
static func units_with_progress(h,book_id) -> Array:
	for book in h.data.books:
		if book.id==book_id:
			var u=book.get("units",[])
			return u if u is Array else []
	return []

## 提交战区给 bridge
static func pick_unit(h,unit_id) -> void:
	h.book_draft["unit"]=unit_id
	h.bridge.request("unit_select",{"unit":unit_id})
	h.rebuild()

## 卡片网格布局。
##
## 修复的缺陷：原实现把 N 个题包单行等分（1216/N），
## 题包从 2 个增加到 6 个后单卡只剩 191px，
## 题名（如「语文·二年级下册」需 160px+）与战区按钮全部挤压重叠。
## 现在按列数分行：<=2 个用 1 行，<=6 个用 2 行 × 3 列，更多用 3 行。
static func grid_columns(total:int) -> int:
	if total <= 2: return maxi(1, total)
	if total <= 6: return 3
	return 4

static func card_rect(index:int,total:int) -> Rect2:
	var cols := grid_columns(total)
	var rows := int(ceil(float(total) / float(cols)))
	var gap := 16.0
	var area_w := 1216.0
	var area_h := 252.0
	if rows > 1:
		area_h = 126.0   # 两行时压缩单卡高度，给下方控件留空间
	var card_w := (area_w - gap * (cols - 1)) / cols
	var card_h := (area_h - gap * (rows - 1)) / rows
	var col := index % cols
	var row := int(index / cols)
	return Rect2(CARD_ORIGIN + Vector2(col * (card_w + gap), row * (card_h + gap)),
		Vector2(card_w, card_h))

static func build(h) -> void:
	h.button("返回今日计划",Rect2(1024,80,224,36),func():close(h)).add_theme_font_size_override("font_size",15)
	h.button("练习册导入",Rect2(826,80,182,36),func():h.custom_book_ui.open(h),false,not h.state().is_empty() and h.state().get("outcome")==null).name="EditCustomBook"
	for i in h.data.books.size():
		var book:Dictionary=h.data.books[i]
		var selected=h.book_draft.id==book.id
		var b=h.button("",card_rect(i,h.data.books.size()),func():choose(h,"id",book.id))
		b.name="Book_"+book.id
		b.add_theme_stylebox_override("normal",T.style(Color.TRANSPARENT,T.GREEN if selected else T.EDGE,2 if selected else 1))
		b.add_theme_stylebox_override("hover",T.style(Color(T.GREEN,0.06),T.GREEN,2))
	for i in CUSTOM.LEVELS.size():
		var level=CUSTOM.LEVELS[i]
		var b=h.button(CUSTOM.LEVEL_LABELS[i],Rect2(262+i*176,426,164,38),func():choose(h,"difficulty",level),h.book_draft.difficulty==level)
		b.name="Difficulty_"+level
		b.add_theme_font_size_override("font_size",16)
	for i in 3:
		var amount=[5,10,15][i]
		var b=h.button("%d 题" % amount,Rect2(48+i*112,529,100,42),func():choose(h,"batch",amount),h.book_draft.batch==amount)
		b.name="Batch_"+str(amount);b.add_theme_font_size_override("font_size",17)
	for i in 4:
		var amount=[5,10,20,30][i]
		var b=h.button("%d 题" % amount,Rect2(452+i*100,529,90,42),func():choose(h,"goal",amount),h.book_draft.goal==amount)
		b.name="Goal_"+str(amount);b.add_theme_font_size_override("font_size",17)
	# 战区选择（仅题包有 units）
	# 网格行数决定战区行的纵向位置：两行卡片时下移，避免与卡片重叠
	var grid_rows := int(ceil(float(h.data.books.size()) / float(grid_columns(h.data.books.size()))))
	var unit_y: float = 336.0 if grid_rows <= 1 else 372.0
	var units:=units_with_progress(h,h.book_draft.id)
	if units.size()>0:
		for i in units.size():
			var u:Dictionary=units[i]
			var active=str(h.book_draft.get("unit",""))==str(u.id)
			var ub=h.button(str(u.name),Rect2(48+i*240,unit_y,228,40),func():pick_unit(h,u.id),active)
			ub.name="Unit_"+str(u.id)
			ub.add_theme_font_size_override("font_size",14)
	var save=h.button("保存题包与计划",Rect2(920,529,304,42),func():h.bridge.request("book_plan_save",h.book_draft.duplicate()),true)
	save.name="SaveBookPlan";save.add_theme_font_size_override("font_size",19)

static func draw(h) -> void:
	h.text_at("选择题包",32,113,30,T.TEXT)
	h.text_at("选定一册题包，把每天的练习变成一次行动。",222,111,14,T.MUTED)
	for i in h.data.books.size():
		var book:Dictionary=h.data.books[i]
		var selected=h.book_draft.id==book.id
		var r=card_rect(i,h.data.books.size())
		var x=r.position.x;var y=r.position.y
		h.draw_rect(r,T.SURFACE)
		h.draw_rect(Rect2(x,y,5,r.size.y),T.GREEN if selected else T.EDGE)
		# 卡片高度随行数变化（两行时 126px，一行时 252px），
		# 文字纵向位置按卡片高度比例计算，避免两行布局时内容溢出卡片。
		var compact: bool = r.size.y < 200.0
		var code_y: float = y + (18.0 if compact else 31.0)
		var title_y: float = y + (40.0 if compact else 66.0)
		var count_y: float = y + (70.0 if compact else 108.0)
		h.text_at(book_code(book),x+13,code_y,14,T.GREEN if selected else T.MUTED,-1,true)
		h.text_at(book_title(book),x+13,title_y,20 if compact else 20,T.TEXT,r.size.x-24)
		h.text_at("%d" % CUSTOM.count(book,h.book_draft.difficulty),x+13,count_y,32 if not compact else 26,T.GREEN if selected else T.TEXT,-1,true)
		h.text_at("当前范围",x+107,count_y-3,13,T.MUTED)
		if not compact:
			h.text_at(book_note(book),x+13,y+139,12,T.MUTED,r.size.x-23)
			h.draw_line(Vector2(x+13,y+153),Vector2(r.end.x-13,y+153),T.EDGE)
			h.text_at("已学 %d  /  到期 %d" % [book.seen,book.get("due",0)],x+13,y+179,13,T.MUTED,r.size.x-23)
			h.bar(Rect2(x+13,y+192,r.size.x-26,4),book.seen,book.count,T.GREEN)
			var sample:PackedStringArray=[]
			for j in mini(3,book.preview.size()):sample.append(book.preview[j].word)
			h.text_at(" · ".join(sample),x+13,y+224,12,T.MUTED,r.size.x-23,true)
		else:
			# 紧凑卡：只保留进度条，省掉预览行，避免与下方控件重叠
			h.text_at("已学 %d / 到期 %d" % [book.seen,book.get("due",0)],x+13,y+r.size.y-22,12,T.MUTED,r.size.x-23)
			h.bar(Rect2(x+13,y+r.size.y-10,r.size.x-26,3),book.seen,book.count,T.GREEN)
	var units2:=units_of(h,h.book_draft.id)
	if units2.size()>0:
		h.text_at("战区 / 据点",48,306,18,T.TEXT)
		h.text_at("选定战区后，本轮只练该单元的知识点",268,306,13,T.MUTED)
		var cur:=str(h.book_draft.get("unit",""))
		var cur_name:=""
		var cur_code:=""
		for u in units2:
			if str(u.id)==cur:
				cur_name=str(u.name);cur_code=str(u.get("codename",""));break
		# 每个战区按钮下方显示 已学/总数
		for i in units2.size():
			var uu:Dictionary=units2[i]
			var seen_n=int(uu.get("seen",0))
			var total_n=int(uu.get("count",0))
			var bx:=48+i*240
			h.text_at("%d/%d" % [seen_n,total_n],bx,380,12,T.MUTED,60)
			h.bar(Rect2(bx+58,384,170,3),seen_n,total_n,T.GREEN)
		if cur_code!="":
			h.text_at(cur_code,48,398,13,T.GREEN,1200)
	h.text_at("题目难度",48,452,18,T.TEXT)
	h.text_at("基础题按已掌握程度筛选",804,452,13,T.MUTED)
	h.panel(Rect2(32,485,1216,117),T.SURFACE)
	h.text_at("每轮题数",48,516,18,T.TEXT)
	h.text_at("每日总目标",452,516,18,T.TEXT)
	var name=h.book_draft.id
	for book in h.data.books:
		if book.id==h.book_draft.id:name=book.name;break
	h.text_at(name,920,516,18,T.GREEN,304)
	h.text_at("到期复习优先，之后再补新题。",48,590,12,T.MUTED)
	h.text_at("保存后用于后续计划；当前行动与历史学习记录保留。",32,140,12,T.DIM,860)
