# 外部素材來源（皆為 CC0 公眾領域，可自由使用）

| 檔案 | 用途 | 作者／來源 | 授權 |
|---|---|---|---|
| models/robot-expressive.glb | Boss「鐵骸機兵」 | Tomás Laulhé (Quaternius)，Don McCurdy 修改；取自 three.js 範例 `examples/models/gltf/RobotExpressive` | CC0 1.0 |
| models/enemy-flying.glb、models/Textures/colormap.png | 小怪「砲擊無人機」、Boss「天眼母艦」 | Kenney — Starter Kit FPS (github.com/KenneyNL/Starter-Kit-FPS) | CC0 1.0 |
| sounds/enemy_attack.ogg、enemy_destroy.ogg、enemy_hurt.ogg、blaster.ogg | 無人機射擊／爆炸、Boss 受擊、火箭拳與光束 | Kenney — Starter Kit FPS | CC0 1.0 |

## 日文配音（assets/sounds/voice/）
- 由開源 TTS 模型 **Kokoro-82M**（hexgrad，Apache-2.0）生成，音色 jf_alpha（女）／jm_kumo（男），
  使用 kokoro-onnx 執行、misaki 日文 G2P；之後以 ffmpeg 做變調、壓縮、EQ 與殘響。

## 滑板模型（assets/models/skateboard/board.glb）
- 來源：Vibin LLC「Trick Lab」https://github.com/Vibin-LLC-2025/trick-lab （MIT License，授權全文見同資料夾 LICENSE-TrickLab.txt）
- 依真實尺寸建模的 8 吋滑板（7 層楓木板、砂紙、鋁合金橋、輪子）。板底圖案由遊戲自行繪製（js/skateboard.js），未使用原作品牌圖。
- assets/libs/basis/：three.js 附帶的 Basis Universal 轉碼器（Apache-2.0），用來讀取模型內的 KTX2 貼圖。

## 角色服裝（js/outfits.js）
- 全部程序化生成：沿著角色身體量測輪廓長出布料網格，再綁到同一副骨架；圖樣（麻葉、青海波、櫻花、小札）以 canvas 繪製。
