"""按文案更新三张卡片的 JSON 配置 + 重新生成文字图（保持 skill 原样式）。

用法：改下面的 CARDS 字典，然后运行：
    python holo-app/update_card_info.py
"""
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "holo-app"
SKILL = Path("C:/Users/liangtz/.workbuddy/skills/holo-card-studio/scripts")

CARDS = {
    "cat-fortune": {
        "title": "大胖狸·暴富",
        "subtitle": "FAT TABBY · FORTUNE",
        "technique": "财源滚滚",
        "tagline": "胖狸一坐，财源滚滚",
        "edition": "001 / 999",
        "collection": "胖狸",
        "description": "胖狸镭射收藏卡。",
    },
    "cat-lenticular": {
        "title": "大胖狸·干饭摆烂",
        "subtitle": "Dry rice and spoiled food",
        "technique": "吃饱摆烂",
        "tagline": "吃饱摆烂",
        "edition": "002 / 999",
        "collection": "胖狸",
        "description": "正看干饭魂爆发，倾斜摆烂魂上线。",
        "states": {
            "a": {"label": "干饭魂", "caption": "满级干饭模式"},
            "b": {"label": "摆烂魂", "caption": "猫饼摊平中"},
        },
    },
    "koi-holo": {
        "title": "墨锦鲤",
        "subtitle": "INK KOI · 水镜之灵",
        "technique": "锦鲤跃渊",
        "tagline": "一尾游墨，映月成光",
        "edition": "001 / 999",
        "collection": "其他",
        "description": "锦鲤跃渊层镭射收藏卡。",
    },
}

TEXT_FIELDS = ("title", "subtitle", "technique", "tagline", "edition", "collection", "description")


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("  写入", path.relative_to(ROOT))


def main():
    # 1. 更新观看页 config.json + 首页 index.json
    index_path = APP / "cards" / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    index_by_id = {c["id"]: c for c in index["cards"]}

    for cid, text in CARDS.items():
        print(f"[{cid}]")
        cfg_path = APP / "cards" / cid / "config.json"
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        for k in TEXT_FIELDS:
            if k in text:
                cfg[k] = text[k]
        if "states" in text:
            cfg["states"] = text["states"]
        write_json(cfg_path, cfg)

        entry = index_by_id.get(cid)
        if entry:
            for k in ("title", "subtitle", "edition", "collection"):
                if k in text:
                    entry[k] = text[k]
    write_json(index_path, index)

    # 2. 同步 card-projects 的源配置（供文字图生成脚本读取）
    for cid, text in CARDS.items():
        src = ROOT / "card-projects" / cid / "card-config.json"
        if not src.exists():
            print("  跳过源配置（不存在）", src.relative_to(ROOT))
            continue
        cfg = json.loads(src.read_text(encoding="utf-8"))
        for k in TEXT_FIELDS:
            if k in text:
                cfg[k] = text[k]
        if "states" in text:
            cfg["states"] = text["states"]
        write_json(src, cfg)

    # 3. 重新生成文字图：project 源 -> text.png -> text.webp -> holo-app
    for cid in CARDS:
        project = ROOT / "card-projects" / cid
        mode = "lenticular" if cid == "cat-lenticular" else "holographic"
        script = SKILL / mode / "generate_typography.py"
        print(f"[{cid}] 生成文字图 ({mode})")
        subprocess.run([sys.executable, str(script), str(project)], check=True)
        png = project / "assets" / "text.png"
        with Image.open(png) as im:
            dest = APP / "cards" / cid / "assets" / "text.webp"
            im.save(dest, "WEBP", quality=92, method=6)
            print("  ->", dest.relative_to(ROOT), im.size)

    print("完成。")


if __name__ == "__main__":
    main()
