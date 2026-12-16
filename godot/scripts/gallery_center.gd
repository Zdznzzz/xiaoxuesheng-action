extends RefCounted
## 缴获室（收藏室）：只陈列大红档物资（Lv.6 + Lv.7）。
##
## 用户要求：收藏室只显示「大红」的内容，其他档位不显示。
## 因此本页面所有查询都经 LootSystem.is_red() 过滤，不存在「显示全部」的入口。
##
## 数据：profile.loot.collected（id -> {firstAt, count}），由 bridge 侧维护；
## 本页面只读取与绘制，不写存档。

const T=preload("res://scripts/design_tokens.gd")
const Loot=preload("res://scripts/loot_system.gd")

const PAGE_SIZE=12

## 已收集的大红，按首次获得时间倒序。
static func red_items(h) -> Array:
	var profile=h.profile()
	var collected:Dictionary=profile.get("loot",{}).get("collected",{})
	var out:Array=[]
	for id in collected:
		var row=collected[id]
		var grade=int(row.get("grade",0)) if row is Dictionary else 0
		if not Loot.is_red(grade): continue
		out.append({"id":id,"name":str(row.get("name","")) if row is Dictionary else "",
			"grade":grade,"firstAt":str(row.get("firstAt","")) if row is Dictionary else "",
			"count":int(row.get("count",1)) if row is Dictionary else 1})
	out.sort_custom(func(a,b): return str(a.firstAt)>str(b.firstAt))
	return out

static func pages(h) -> int:
	return maxi(1,ceili(float(red_items(h).size())/PAGE_SIZE))

## 网格布局：4 列 × 3 行。整页计算，供绘制与点击共用。
static func slot_rect(index:int) -> Rect2:
	var cols=4
	var cell_w=286.0
	var cell_h=124.0
	var origin=Vector2(32,190)
	var col=index%cols
	var row=int(index/cols)
	return Rect2(origin+Vector2(col*cell_w,row*cell_h),Vector2(cell_w-12,cell_h-12))

static func build(h) -> void:
	var total=red_items(h).size()
	var pg=clampi(int(h.data.get("galleryPage",0)),0,pages(h)-1)
	var shown=mini(PAGE_SIZE,maxi(0,total-pg*PAGE_SIZE))
	for i in shown:
		var item=red_items(h)[pg*PAGE_SIZE+i]
		var b=h.button("",slot_rect(i),func(): h.bridge.request("loot_select",{"id":item.id}),false,false)
		b.name="GallerySlot_%d" % i
		b.tooltip_text="%s · Lv.%d · 缴获 %d 次" % [item.name,item.grade,item.count]
	if pages(h)>1:
		var prev=h.button("‹",Rect2(1120,646,34,28),func(): h.data.galleryPage=maxi(0,pg-1);h.rebuild(),false,pg==0)
		prev.name="GalleryPrev"
		var nxt=h.button("›",Rect2(1214,646,34,28),func(): h.data.galleryPage=mini(pages(h)-1,pg+1);h.rebuild(),false,pg>=pages(h)-1)
		nxt.name="GalleryNext"

static func draw(h) -> void:
	var items=red_items(h)
	var pg=clampi(int(h.data.get("galleryPage",0)),0,pages(h)-1)

	h.text_at("缴获室",32,116,32,T.TEXT)
	h.text_at("只陈列大红物资 · 共 %d 件" % items.size(),214,112,15,T.ORANGE)
	h.panel(Rect2(32,150,1216,492),T.SURFACE)

	if items.is_empty():
		h.text_at("还没有缴获过大红物资。",48,330,20,T.MUTED)
		h.text_at("答对题目会随机获得物资，大红很稀有，多打几局。",48,364,14,T.DIM)
		h.draw_line(Vector2(32,666),Vector2(1248,666),T.EDGE)
		return

	var rows=items.slice(pg*PAGE_SIZE,mini(items.size(),pg*PAGE_SIZE+PAGE_SIZE))
	for i in rows.size():
		var item:Dictionary=rows[i]
		var r=slot_rect(i)
		var tint=Loot.grade_color(int(item.grade))
		# 展位：底 + 品级色描边（红档统一用红边，深浅区分 Lv.6/Lv.7）
		h.draw_rect(r,Color(T.DEEP,0.92))
		h.draw_rect(r,tint,false,2)
		# 图标区（等比、不拉伸），与角色立绘同一处理方式
		Loot.icon(h,str(item.id),Rect2(r.position+Vector2(10,10),Vector2(104,104)))
		# 文字区
		var tx=r.position.x+124
		h.text_at(str(item.name),tx,r.position.y+34,15,T.TEXT,r.size.x-132)
		h.text_at("%s · Lv.%d" % [Loot.grade_name(int(item.grade)),int(item.grade)],tx,r.position.y+58,12,tint)
		h.text_at("缴获 %d 次" % int(item.count),tx,r.position.y+80,11,T.MUTED)
		h.text_at(str(item.firstAt).substr(0,10),tx,r.position.y+98,10,T.DIM)

	h.draw_line(Vector2(32,666),Vector2(1248,666),T.EDGE)
	h.text_at("共 %d 件大红 · 第 %d / %d 页" % [items.size(),pg+1,pages(h)],32,684,12,T.MUTED)
