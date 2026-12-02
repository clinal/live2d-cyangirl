# 青蓝少女 · 单图生成的真实 Live2D 模型

**在线预览**：<https://clinal.github.io/live2d-cyangirl/>

## 这是什么

- 一份**真正的 `.moc3`**：由反向工程的 moc3 编码器从分层图生成（没有用 Cubism Editor，也没有套用别人的模型模板）。
- 渲染用**官方 Cubism Core** + `pixi-live2d-display`（第三方前端库），不是手写渲染器。
- 配套 `model3.json` / `physics3.json` / `motion3.json` / `cdi3.json`。

## 分层与绑定

| 层 | 说明 |
| --- | --- |
| `00_hair_back` | 后发（整块头发的后层） |
| `05_torso` | 身体、衣服、手臂、抱着的玩偶 |
| `10_face_base` | 脸部皮肤（眼、嘴、刘海区域已补肤色） |
| `11_eye_white_l` / `12_eye_white_r` | 左右眼（含虹膜、镜框） |
| `20_mouth` (+ `mouth_cavity`) | 嘴与口腔 |
| `40_hair_front_l/r` | 刘海与前侧发 |
| `50_accessory` | 帽子、帽子上的玩偶、蝴蝶结、发夹、星星等头饰 |

参数：`ParamAngleX/Y/Z`、`ParamEyeLOpen/ROpen`、`ParamEyeBallX/Y`、`ParamMouthOpenY`、`ParamMouthForm`。

- **转头**：以脖子为支点的三轴连续变换，同时作用于整个头部组（脸、眼、嘴、头发、帽子、头饰），所以各层不会错位；身体保持不动。
- **眨眼**：眼睛网格向下方收拢（keyform），眼窝处是拟合回的肤色。
- **口型**：嘴的 keyform 打开口腔内层。

## 已知限制（这一版）

1. 转头是「平移 + 轻微压缩」的近似，不是真正的 3D warp；±30° 时会显得偏平。
2. 头发没有独立物理；`physics3.json` 产出了但没有驱动（关掉是为了避免分层接缝在摆动时露出）。
3. 抠图仍残留少数浅色纸片装饰（画面顶部与右缘的碎点/翅膀形），它们是和人物浅色区连通的，需要逐块手工剔。
4. 手贴脸：手属于身体层，头转时会与脸产生轻微相对位移。

## 本地运行

```sh
python3 -m http.server 8000
```

## 版权

角色与插画归原作者所有，仅用于本次演示。
