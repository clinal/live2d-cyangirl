# Live2D test

Static web viewer for generated Live2D models.

- Preview: <https://clinal.github.io/live2d-test/>
- Models are identified by a numeric id only.

## Layout

```
index.html
viewer.js
vendor/                 live2dcubismcore / pixi / pixi-live2d-display
models.json             [{ "id": "1", "file": "model.model3.json?v=..." }]
models/<id>/            model.model3.json, model.moc3, textures/, motions
```

## Adding a model

1. Put its bundle under `models/<id>/` (numeric id, no names).
2. Add one line to `models.json`.
3. Open the page with `?id=<id>` (the first entry is the default).

## Docs

- [模型 2 技术文档](docs/model-2.md) — 分层、绑定、参数、打分、复现步骤

## Params

`ParamEyeLOpen/ROpen`, `ParamEyeBallX/Y`, `ParamMouthOpenY/Form`, `ParamBrowLY/RY`,
`ParamHairFront*` / `ParamHairBack*`.

Id `2` also has `ParamAngleX/Y/Z`: the head turns (idle sway plus pointer follow, `?head=-1..1`
overrides it). Id `1` is a static-head build, so those parameter writes are ignored there.
