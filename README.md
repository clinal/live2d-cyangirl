# 青蓝少女 · 单图生成的真实 Live2D 模型（固定头部 + 自动待机）

**在线预览**：<https://clinal.github.io/live2d-cyangirl/>

## 这一版的取法

**静态合成层**：除头发、眼、嘴之外的所有像素（手臂、手、玩偶、眼镜、发饰、背景薄纱）直接用原图的像素做成一层压在最上面，
所以手臂、手、配饰永远和原图一致，不会因为自动分层把手臂分丢。

头部与身体**完全固定**（模型里没有 `ParamAngle*` / `ParamBodyAngle*`），所以手停在原位、不会滑动；
所有"活着"的感觉来自：

- **头发**：按"发根不动、发梢动"的权重自建了 9 条发丝参数（前发/后发各自独立相位），分层摆动，不是整块平移
- **眼睛**：真实闭眼美术（eyelash + eye_closed 贴图），自然眨眼节奏，偶发连眨；视线做慢漂移 + 随机扫视
- **嘴**：呼吸式轻微开合；点「麦克风口型」后按音量驱动
- **眉毛**：不定时轻微抬起

渲染：官方 `live2dcubismcore` + `pixi-live2d-display`。

## 层（来自 See-through，1024/30 步）

`front hair / back hair / headwear / face / eyebrow / eyelash / irides / eyewhite / eyewear / ears / earwear / nose / mouth / neck / neckwear / topwear / handwear`

身体（topwear + handwear + neckwear）合并为一个 `torso` 层，避免手臂被当成独立关节转走。

## 参数

`ParamEyeLOpen/ROpen`、`ParamEyeBallX/Y`、`ParamMouthOpenY/Form`、`ParamBrowLY/RY`、`ParamHairFront*` / `ParamHairBack*`（发丝），无头部/身体角度参数。

## 已知问题

- 手压脸的接触边仍靠原图，头部固定后不会再错位，但脸的遮挡区没有补画（改头做表情时会缺）
- See-through 的 handwear 层被切得较碎，左袖偏薄
- 1024 输出；1280 会更细

## 本地运行

```sh
./run.sh    # http://127.0.0.1:8000/
```

## 版权

角色与插画归原作者所有，仅用于本次演示。
