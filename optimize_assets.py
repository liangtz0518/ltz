#!/usr/bin/env python3
"""把卡片素材压成 WebP，并生成移动端封面缩略图。

用法：python optimize_assets.py
- 保留原 PNG（确认线上无误后可手动删除）
- 自动把 cards/index.json 与各 config.json 的引用改成 WebP
"""
import json
import os
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
CARDS = ROOT / "cards"
QUALITY_ASSET = 88
QUALITY_COVER = 87
QUALITY_THUMB = 80
THUMB_WIDTH = 540


def webp(src: Path, dst: Path, quality: int, width: int | None = None) -> tuple[int, int]:
    with Image.open(src) as im:
        im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
        if width and im.width > width:
            h = round(im.height * width / im.width)
            im = im.resize((width, h), Image.LANCZOS)
        im.save(dst, "WEBP", quality=quality, method=6)
    return src.stat().st_size, dst.stat().st_size


def main():
    before = after = 0
    for card in sorted(CARDS.iterdir()):
        if not card.is_dir() or not (card / "config.json").exists():
            continue
        cover = card / "cover.png"
        if cover.exists():
            for dst, q, w in (
                (card / "cover.webp", QUALITY_COVER, None),
                (card / "cover-sm.webp", QUALITY_THUMB, THUMB_WIDTH),
            ):
                b, a = webp(cover, dst, q, w)
                before += b
                after += a
                print(f"{dst.relative_to(ROOT)}: {b/1024:.0f}KB -> {a/1024:.0f}KB")
        assets = card / "assets"
        if assets.exists():
            for src in sorted(assets.glob("*.png")):
                dst = src.with_suffix(".webp")
                b, a = webp(src, dst, QUALITY_ASSET)
                before += b
                after += a
                print(f"{dst.relative_to(ROOT)}: {b/1024:.0f}KB -> {a/1024:.0f}KB")
        cfg_path = card / "config.json"
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        changed = False
        for key, value in list(cfg.get("assets", {}).items()):
            if value.endswith(".png"):
                cfg["assets"][key] = value[:-4] + ".webp"
                changed = True
        if changed:
            cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"{cfg_path.relative_to(ROOT)}: 素材引用已改为 WebP")

    index_path = CARDS / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    for c in index.get("cards", []):
        cover = c.get("cover", "")
        if cover.endswith(".png"):
            c["cover"] = cover[:-4] + ".webp"
        c["coverThumb"] = "./cover-sm.webp"
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"总计: {before/1048576:.1f}MB -> {after/1048576:.1f}MB ({(1-after/before)*100:.0f}% 缩减)")


if __name__ == "__main__":
    main()
