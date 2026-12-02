extends "res://scripts/voice_pack.gd"

## 英语题包与考试分组已移除；语音包不再按考试类型过滤。

var book_id=""

func suitable(clips_for_event:Array,_book:String) -> Array:
	return clips_for_event

func page_candidates(key:String,book:String) -> Array:
	return suitable(super.page_candidates(key,book),book)

func event_clips(event:String) -> Array:
	return suitable(super.event_clips(event),book_id)
