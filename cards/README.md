# 闪卡数据目录

每个子目录就是一张卡。APP 首页读取 `index.json` 决定显示哪些卡。

## 新增一张卡

1. 在 `cards/` 下新建英文目录，例如 `my-new-card/`。
2. 放入以下文件：

```text
cards/my-new-card/
├── config.json          # 卡面配置，assets 路径保持 ./assets/...
├── cover.png            # 首页封面，建议用渲染图
└── assets/
    ├── subject.png
    ├── background.png
    ├── lineart.png
    ├── text.png
    └── card.glb
```

3. 在 `index.json` 的 `cards` 数组最前面加一条：

```json
{
  "id": "my-new-card",
  "title": "卡片标题",
  "subtitle": "ENGLISH SUBTITLE",
  "edition": "001 / 001",
  "collection": "系列名",
  "cover": "./cover.png",
  "tags": ["标签"]
}
```

4. 提交到 `main` 分支，GitHub Pages 自动更新，手机 APP 下拉刷新即可看到。

也可以用本地脚本自动复制并更新索引：

```bash
python add_card.py <卡片项目目录> <英文id>
```

`<卡片项目目录>` 需要包含 `web/card-config.json`、`renders/hero.png`、`web/assets/` 五个文件。
