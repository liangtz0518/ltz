"""把一张做好的卡加入 PWA 的 cards 目录，并更新 index.json。"""
import argparse
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CARDS = ROOT / "cards"
INDEX = CARDS / "index.json"
FILES = ["subject.png", "background.png", "lineart.png", "text.png", "card.glb"]
LENTICULAR_FILES = ["image_a.png", "image_b.png", "text.png", "line_a.png", "line_b.png", "card.glb"]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("project", help="卡片项目目录，例如 card-projects/cat-fortune")
    p.add_argument("id", help="仓库内的英文目录名，例如 cat-fortune")
    p.add_argument("--title")
    p.add_argument("--subtitle")
    p.add_argument("--collection")
    p.add_argument("--edition")
    a = p.parse_args()

    project = Path(a.project).resolve()
    target = CARDS / a.id
    if target.exists():
        shutil.rmtree(target)
    (target / "assets").mkdir(parents=True)

    config_src = project / "web" / "card-config.json"
    if not config_src.exists():
        config_src = project / "card-config.json"
    shutil.copy2(config_src, target / "config.json")
    config = json.loads(config_src.read_text(encoding="utf-8-sig"))

    cover_src = project / "renders" / "hero.png"
    if not cover_src.exists():
        raise FileNotFoundError("找不到封面：" + str(cover_src))
    shutil.copy2(cover_src, target / "cover.png")

    assets = LENTICULAR_FILES if config.get("mode") == "lenticular" else FILES
    for name in assets:
        shutil.copy2(project / "web" / "assets" / name, target / "assets" / name)

    data = json.loads(INDEX.read_text(encoding="utf-8")) if INDEX.exists() else {"cards": []}
    data["cards"] = [c for c in data["cards"] if c.get("id") != a.id]
    data["cards"].insert(0, {
        "id": a.id,
        "title": a.title or config.get("title", a.id),
        "subtitle": a.subtitle or config.get("subtitle", ""),
        "edition": a.edition or config.get("edition", "001 / 001"),
        "collection": a.collection or config.get("collection", ""),
        "cover": "./cover.png",
        "tags": [],
    })
    INDEX.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("已加入：", target)
    print("已更新：", INDEX)


if __name__ == "__main__":
    main()
