extends RefCounted
## 物资掉落与收藏（GDD §4.2.1）。
##
## 数据来源：godot/data/loot-index.json（1655 件官方物资，按官方等级 0–7 分档）
## 贴图来源：godot/assets/ui/loot/<id>.png（336×336 透明底 PNG，引擎按需缩放）
##
## 概率规则见 tools/loot-probability.mjs，本模块只做「按表抽样」，不重新定义权重。
## 关键约束：
##   - 全量 1655 件均可掉落（无白名单、无黑名单）；
##   - 大红（Lv.6 + Lv.7，共 179 件）单件概率 6%，保证 2–3 局一见；
##   - 收藏室只收录红档（Lv.6/Lv.7），其他档位不进入收藏。

const INDEX_PATH="res://data/loot-index.json"
const TEXTURE_ROOT="res://assets/ui/loot/"

## 红档起始等级：Lv.6 起算（含 Lv.7）
const RED_MIN_GRADE=6

## 红档单件掉落概率，与 tools/loot-probability.mjs 的 RED_DROP_RATE 必须一致。
const RED_DROP_RATE=0.06

## 非红档相对权重，与 tools/loot-probability.mjs 的 TIER_WEIGHTS 必须一致。
const TIER_WEIGHTS={0:26,1:22,2:17,3:13,4:9,5:6}

## 各档颜色，取自官方素材页的等级徽章配色。
const GRADE_COLORS={
	0:Color("9e9e9e"),1:Color("9e9e9e"),2:Color("58b368"),3:Color("4a90e2"),
	4:Color("a45ee5"),5:Color("ffa726"),6:Color("e53935"),7:Color("b91c1c"),
}
const GRADE_NAMES={0:"白",1:"灰",2:"绿",3:"蓝",4:"紫",5:"橙金",6:"大红",7:"深红"}

static var _items=[]        # [{id,name,grade}]
static var _byGrade={}      # grade -> [item]
static var _textures={}     # id -> Texture2D
static var _rng=RandomNumberGenerator.new()

## 载入索引（幂等）。失败时返回 false，由调用方决定降级行为。
static func ensure_loaded() -> bool:
	if not _items.is_empty(): return true
	if not FileAccess.file_exists(INDEX_PATH): return false
	var raw=FileAccess.get_file_as_string(INDEX_PATH)
	var parsed=JSON.parse_string(raw)
	if not (parsed is Array): return false
	_items=parsed
	_byGrade={}
	for it in _items:
		var g=int(it.get("grade",0))
		if not _byGrade.has(g): _byGrade[g]=[]
		_byGrade[g].append(it)
	if _rng.seed==0:
		_rng.randomize()
	return not _items.is_empty()

static func total() -> int:
	ensure_loaded()
	return _items.size()

static func count_of_grade(grade:int) -> int:
	ensure_loaded()
	return (_byGrade.get(grade,[]) as Array).size()

static func red_count() -> int:
	var n=0
	for g in _byGrade:
		if g>=RED_MIN_GRADE: n+=(_byGrade[g] as Array).size()
	return n

static func is_red(grade:int) -> bool:
	return grade>=RED_MIN_GRADE

static func grade_color(grade:int) -> Color:
	return GRADE_COLORS.get(grade,Color.WHITE)

static func grade_name(grade:int) -> String:
	return GRADE_NAMES.get(grade,"")

## 抽一件物资，返回 {id,name,grade}；索引未就绪返回空字典。
static func roll() -> Dictionary:
	if not ensure_loaded(): return {}

	# 先决定是否命中红档
	if _rng.randf() < RED_DROP_RATE:
		var reds:Array=[]
		for g in _byGrade:
			if g>=RED_MIN_GRADE: reds.append_array(_byGrade[g])
		if not reds.is_empty():
			return (reds[_rng.randi_range(0,reds.size()-1)] as Dictionary).duplicate()

	# 非红档：按 TIER_WEIGHTS 加权
	var grades:Array=[]
	var weights:Array=[]
	var sum:=0.0
	for g in TIER_WEIGHTS:
		if (_byGrade.get(g,[]) as Array).is_empty(): continue
		grades.append(g);weights.append(float(TIER_WEIGHTS[g]));sum+=float(TIER_WEIGHTS[g])
	if grades.is_empty(): return {}
	var pick=_rng.randf()*sum
	var acc:=0.0
	var chosen=int(grades[0])
	for i in grades.size():
		acc+=weights[i]
		if pick<=acc:
			chosen=int(grades[i]);break
	var pool:Array=_byGrade.get(chosen,[])
	if pool.is_empty(): return {}
	return (pool[_rng.randi_range(0,pool.size()-1)] as Dictionary).duplicate()

## 连续抽 n 件（一局 5–10 题 → n 件）。
static func roll_many(n:int) -> Array:
	var out:Array=[]
	for i in maxi(0,n):
		var it=roll()
		if not it.is_empty(): out.append(it)
	return out

## 物资贴图；缺失返回 null（调用方画占位框，不静默消失）。
static func texture(id:String) -> Texture2D:
	if _textures.has(id): return _textures[id]
	var path=TEXTURE_ROOT+id+".png"
	var tex:Texture2D=load(path) if ResourceLoader.exists(path) else null
	_textures[id]=tex
	return tex

static func has_texture(id:String) -> bool:
	return ResourceLoader.exists(TEXTURE_ROOT+id+".png")

## 画一件物资：按「有效内容」等比缩放并居中。
##
## 为什么不能直接用图片尺寸对齐：
##   实测角色立绘（512×512）内容只占 19.8%、长边填充 61.3%，
##   而官方物资图内容占 71.4%、长边填充 87.2%。
##   若两者都用「图片外框」对齐，物资会显得比角色大一圈，同屏违和。
##
## 因此这里先按 alpha 求内容包围盒，再让包围盒的长边填满 rect 的
## CONTENT_FILL 比例（与角色立绘的视觉重量对齐），最后居中。
## 与角色同屏时，两者的「实体大小」看起来一致。
const CONTENT_FILL=0.86

## 预计算的内容包围盒（id -> Rect2），由 tools/ 侧用 Pillow 求出后落盘。
## 运行时逐像素求 alpha 包围盒太慢，因此离一次。
const BBOX_PATH="res://data/loot-bbox.json"

static var _bbox={}

static func _ensure_bbox() -> void:
	if not _bbox.is_empty(): return
	if not FileAccess.file_exists(BBOX_PATH): return
	var raw=JSON.parse_string(FileAccess.get_file_as_string(BBOX_PATH))
	if not (raw is Dictionary): return
	for id in raw:
		var a=raw[id]
		if a is Array and a.size()==4:
			_bbox[id]=Rect2(float(a[0]),float(a[1]),float(a[2]),float(a[3]))

## 图片在 rect 内的实际绘制区域：以内容包围盒的长边为基准，居中。
static func draw_rect_for(id:String,tex_size:Vector2,rect:Rect2) -> Rect2:
	_ensure_bbox()
	var box:Rect2=_bbox.get(id,Rect2(Vector2.ZERO,tex_size))
	return fit_content(box,tex_size,rect)

## 统一的「显示基准」算法——角色立绘与物资图标都必须走这里。
##
## content 是图片内有效内容的包围盒（相对图片左上角）。
## 把 content 的长边缩放到 rect 的 CONTENT_FILL，再让 content 的中心对准 rect 中心。
## 这样不同留白比例的素材（角色 61.3% vs 物资 87.2%）在同尺寸框里视觉重量一致。
static func fit_content(content:Rect2,tex_size:Vector2,rect:Rect2) -> Rect2:
	if tex_size.x<=0 or tex_size.y<=0: return rect
	var box:=content
	if box.size.x<=0 or box.size.y<=0: box=Rect2(Vector2.ZERO,tex_size)
	var content_long=maxf(box.size.x,box.size.y)
	if content_long<=0: return rect
	var scale=rect.size.x*CONTENT_FILL/content_long
	var draw_size=tex_size*scale
	var content_center=box.position+box.size*0.5
	var target_center=rect.position+rect.size*0.5
	var origin=target_center-draw_size*0.5-(content_center-(tex_size*0.5))*scale
	return Rect2(origin,draw_size)

static func icon(h,id:String,rect:Rect2) -> void:
	var tex:=texture(id)
	if tex==null:
		h.draw_rect(rect,Color(0,0,0,0))
		h.draw_rect(rect,Color("ff9b54"),false,1)
		return
	var size=tex.get_size()
	if size.x<=0 or size.y<=0: return
	h.draw_texture_rect(tex,draw_rect_for(id,size,rect),false,Color.WHITE)

## 物资 + 名称的一格，供结算页 / 收藏室复用。
static func cell(h,item:Dictionary,rect:Rect2,label_px:int=12) -> void:
	var pad=6.0
	var icon_box=Rect2(rect.position+Vector2(pad,pad),Vector2(rect.size.x-pad*2,rect.size.y-pad*2-label_px*1.6))
	icon(h,str(item.get("id","")),icon_box)
	var name=str(item.get("name",""))
	if name.is_empty(): return
	var box=Rect2(rect.position+Vector2(pad,rect.size.y-pad-label_px*1.4),Vector2(rect.size.x-pad*2,label_px*1.4))
	h.text_in_box(name,box,label_px,Color.WHITE,box.size.x)
