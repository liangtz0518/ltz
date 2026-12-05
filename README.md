# LTZ 闪卡库

一个深色高级感的安卓可安装 PWA，用来查看全息镭射闪卡。卡片数据全部来自本仓库 `cards/` 目录，新增卡片提交后 APP 即可看到。

## 手机安装

1. 安卓 Chrome / Edge 打开：`https://liangtz0518.github.io/ltz/`
2. 菜单 → **添加到主屏幕** / **安装应用**
3. 桌面会出现「闪卡库」图标，点开就是全屏 APP

## 功能

- 深色高质感界面，中文
- 卡片瀑布流列表
- 3D 闪卡查看器：拖动旋转、翻面、自动旋转、缩放、材质/景深滑杆、保存图片
- 离线缓存已看过的卡片
- 下拉刷新按钮可获取最新卡片

## 新增卡片

见 [`cards/README.md`](cards/README.md)。简单说：往 `cards/` 放一个卡片文件夹，再在 `cards/index.json` 加一条记录，提交即可。

## 本地开发

```bash
python -m http.server 8000
```

浏览器打开 `http://127.0.0.1:8000`。注意 PWA/service worker 需要 HTTPS 或 localhost 才能完整生效。
