# 青蓝少女 · 单图生成的真实 Live2D 模型（See-through 版）

**在线预览**：<https://clinal.github.io/live2d-cyangirl/>

## 这一版是怎么做的

1. **单图分层**：[See-through](https://github.com/shitagaki-lab/see-through)（SIGGRAPH 2026，SDXL 系）在 RTX 4090 上跑 1024/30 步，拆出 23 个带深度序的语义层 PSD，并补全被遮挡的区域。
   - 输入先垫成 1416×1416 方图，否则会被裁成正方形丢内容。
2. **自动绑定**：[image2live2d](https://github.com/Wzhang3912/image2live2d) 把 PSD 转成网格/参数/物理，直接编码出 `.moc3`。
3. **转头**：三轴关键帧烘焙到整个头部组（脸、眼、嘴、前后发、眼镜、发饰），身体保持不动。
4. **渲染**：官方 `live2dcubismcore` + `pixi-live2d-display`，页面只负责驱动参数。

## 层（来自 See-through）

`front hair / back hair / headwear / face / eyebrow / eyelash / irides / eyewhite / eyewear / ears / earwear / nose / mouth / neck / neckwear / topwear / handwear`

眼睛是**四件套**（眼白 / 虹膜 / 睫毛 / 闭眼美术），所以眨眼是真正的换图，不是把眼睛压扁。

## 参数

`ParamAngleX/Y/Z`、`ParamEyeLOpen/ROpen`、`ParamEyeBallX/Y`、`ParamMouthOpenY`、`ParamMouthForm`、`ParamBrowLY/RY`、`ParamBreath`。

## 已知问题

- **手压脸**：手是独立层，转头时会有缝，脸的遮挡区还要再 inpaint 一次。
- **玩偶**：handwear 层里被切碎。
- **顶部深色块**：See-through 判定为背景并去掉（边缘破碎、带网点，与右缘"翅膀"同类）；若确认是帽子，需要单独抠一层贴回。
- 1024 输出，脸层约 315×344 px；1280 会更细。

## 本地运行

```sh
./run.sh    # http://127.0.0.1:8000/
```

## 版权

角色与插画归原作者所有，仅用于本次演示。
