# -*- coding: utf-8 -*-
"""去掉源图右下角的『豆包AI生成』水印。
背景是平滑渐变，用上方邻域像素做垂直外推填补，边界羽化避免接缝。"""
from PIL import Image, ImageFilter

SRC = 'C:/Users/liangtz/.workbuddy/clipboard-images/clipboard-2026-12-06T09-52-28-142Z-0fd9f866.jpg'
OUT = 'C:/Users/liangtz/WorkBuddy/2026-12-05-19-01-05/holo-app/brand-source.png'

# 水印矩形（原图 1536x1536）
X0, Y0, X1, Y1 = 1240, 1438, 1525, 1508
# 采样源：水印区正上方等宽的一条带
SRC_TOP = Y0 - 90

im = Image.open(SRC).convert('RGB')
W, H = im.size
px = im.load()

# 用上方同列像素外推填充，纵向做轻微变化避免纯色块
for y in range(Y0, Y1):
    t = (y - Y0) / max(1, (Y1 - Y0))
    sy = int(SRC_TOP - t * 12)
    for x in range(X0, X1):
        px[x, y] = px[x, sy]

# 羽化边界：把替换区边缘与原图做几轮小半径模糊过渡
feather = im.crop((X0 - 12, Y0 - 12, X1 + 12, Y1 + 12)).filter(ImageFilter.GaussianBlur(6))
im.paste(feather, (X0 - 12, Y0 - 12))

im.save(OUT)
print('saved', OUT, im.size)
