"""重新渲染三张卡的封面（文字已更新），并生成 holo-app 用的 cover.webp / cover-sm.webp。"""
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SKILL = Path("C:/Users/liangtz/.workbuddy/skills/holo-card-studio/scripts")
BLENDER = ROOT / "card-projects" / "koi-holo" / "tools" / "blender-4.5.9-windows-x64" / "blender.exe"

CARDS = [
    ("cat-fortune", "holographic"),
    ("koi-holo", "holographic"),
    ("cat-lenticular", "lenticular"),
]

QUALITY_COVER = 88
QUALITY_THUMB = 82
THUMB_WIDTH = 540


def make_covers(hero_png, card_dir):
    with Image.open(hero_png) as im:
        im.convert("RGB").save(card_dir / "cover.webp", "WEBP", quality=QUALITY_COVER, method=6)
        w = THUMB_WIDTH
        h = round(im.height * w / im.width)
        im.convert("RGB").resize((w, h), Image.LANCZOS).save(
            card_dir / "cover-sm.webp", "WEBP", quality=QUALITY_THUMB, method=6)
    print("  封面 ->", card_dir.name, "cover.webp / cover-sm.webp")


def main():
    for cid, mode in CARDS:
        project = ROOT / "card-projects" / cid
        script = SKILL / mode / "build_card.py"
        print(f"[{cid}] 渲染中 ({mode}) ...", flush=True)
        env_config = project / "tools" / "blender-config"
        env_config.mkdir(parents=True, exist_ok=True)
        import os
        env = os.environ.copy()
        env["BLENDER_USER_CONFIG"] = str(env_config)
        subprocess.run(
            [str(BLENDER), "--background", "--factory-startup", "--python-exit-code", "1",
             "--python", str(script), "--", str(project)],
            check=True, env=env)

        renders = project / "renders"
        if mode == "lenticular":
            # 光栅卡只渲染 front/flip/left，封面沿用 front.png
            shutil.copy2(renders / "front.png", renders / "hero.png")
        hero = renders / "hero.png"
        dest = ROOT / "holo-app" / "cards" / cid
        make_covers(hero, dest)
        print(f"[{cid}] 完成", flush=True)
    print("ALL_DONE")


if __name__ == "__main__":
    main()
