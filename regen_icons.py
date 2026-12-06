# -*- coding: utf-8 -*-
"""按品牌更名重绘 PWA 图标：LTZ -> 典藏。风格沿用原图标（深色圆角底 + 金框 + 菱形 + 圆点）。"""
from PIL import Image, ImageDraw, ImageFont

OUT = 'C:/Users/liangtz/WorkBuddy/2026-12-05-19-01-05/holo-app'
GOLD = (216, 181, 118, 255)
# 原 SVG 里菱形填充是金色 opacity .22 叠在深色底上，预混成实色避免 RGBA 合成发白
GOLD_SOFT = (62, 55, 46, 255)
HAIRLINE = (37, 38, 43, 255)
BG_TOP = (20, 21, 27, 255)
BG_BOTTOM = (7, 8, 11, 255)
FONT_PATH = 'C:/Windows/Fonts/msyhbd.ttc'


def gradient(size):
    im = Image.new('RGBA', (size, size))
    px = im.load()
    for y in range(size):
        t = y / max(1, size - 1)
        c = tuple(int(BG_TOP[i] * (1 - t) + BG_BOTTOM[i] * t) for i in range(3)) + (255,)
        for x in range(size):
            px[x, y] = c
    return im


def draw_art(im, scale=1.0, text_y=430):
    """在 512 基准画布上绘制；scale 用于 maskable 的内缩。"""
    d = ImageDraw.Draw(im, 'RGBA')
    S = scale
    cx = 256
    def box(v): return int(256 + (v - 256) * S)

    # 外圈金框
    r = box(454)
    d.rounded_rectangle([box(58), box(58), r, r], radius=int(84 * S), outline=GOLD, width=max(2, int(8 * S)))
    # 内圈浅框
    r2 = box(430)
    d.rounded_rectangle([box(82), box(82), r2, r2], radius=int(66 * S), outline=HAIRLINE, width=max(1, int(3 * S)))

    # 菱形（描边 + 半透明填充）
    diamond = [(cx, box(140)), (box(340), box(256)), (cx, box(372)), (box(172), box(256))]
    inner = [(cx, box(180)), (box(310), box(256)), (cx, box(332)), (box(202), box(256))]
    d.polygon(inner, fill=GOLD_SOFT)
    d.line(diamond + [diamond[0]], fill=GOLD, width=max(2, int(16 * S)), joint='curve')

    # 中心圆点
    rr = max(2, int(26 * S))
    d.ellipse([cx - rr, box(256) - rr, cx + rr, box(256) + rr], fill=GOLD)

    # 文字「典藏」
    fs = max(10, int(34 * S))
    font = ImageFont.truetype(FONT_PATH, fs)
    label = '典藏'
    bb = d.textbbox((0, 0), label, font=font)
    tw = bb[2] - bb[0]
    d.text((cx - tw / 2, box(text_y) - fs), label, font=font, fill=(240, 217, 168, 255))


def rounded_mask(size, radius):
    m = Image.new('L', (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def make_icon(size, filename, maskable=False):
    canvas = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    if maskable:
        # maskable：整幅深色底，内容等比缩小居中
        base = gradient(512)
        draw_art(base, scale=0.56, text_y=418)
        canvas = base
    else:
        g = gradient(512)
        canvas.paste(g, (0, 0), rounded_mask(512, 112))
        draw_art(canvas, scale=1.0, text_y=430)
    out = canvas.resize((size, size), Image.LANCZOS) if size != 512 else canvas
    out.save(f'{OUT}/{filename}')
    print('wrote', filename, out.size)


make_icon(192, 'icon-192.png')
make_icon(512, 'icon-512.png')
make_icon(512, 'icon-maskable-512.png', maskable=True)
make_icon(180, 'apple-touch-icon.png')
