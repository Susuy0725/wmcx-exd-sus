# WMCX 擴充程式儲存庫 (`wmcx-exd-sus`)

為 [Web mai Chart X](https://github.com/Susuy0725/web-mai-chart-x) 開發的官方 Extension API v1 擴充程式與 WERP v1.0 靜態儲存庫，包含以下外掛套件：

1. **手順解析引擎 (`com.susuy0725.hand-hint-engine`)**
2. **譜面配置指示器 (`com.susuy0725.pattern-indicator`)**

---

## 1. 手順解析引擎 (`com.susuy0725.hand-hint-engine`)

參照 `web-mai-chart-x` 的 `hand` 分支演算法實作，並以非侵入式疊加圖層架構整合至 `main` 分支的擴充程式系統。

- **自動手順推算引擎（Beam Search DP, $B = 8$）**：拆解 Slide 星星頭與滑動啟動時間、偵測單向圓周刷鍵區段、支援 WiFi (`w`) 雙手分配與並發連鎖 Slide。
- **零修改凍結快照**：分析結果儲存於 `WeakMap`，不改寫 `ctx.chart.getSnapshot()` 所回傳的凍結音符物件。
- **主圓盤與視覺化編輯器疊加 (`main` / `visual` `afterNotes`)**：虛擬雙手游標與 7 點漸層軌跡、音符手順角標/色環、編輯器手順徽章。
- **原生選單與五語系支援**：提供 `zh-TW`、`zh-CN`、`en`、`ja`、`ko` 字典與 Popover 設定面板。

---

## 2. 譜面配置指示器 (`com.susuy0725.pattern-indicator`)

針對不想使用雷達圖的製譜師與玩家設計，結合手順解析引擎，透過 **Shadow DOM 十大配置類圖卡片 + 手順流暢度指標 + 難度構成比例條 + 全曲配置強度時間軸**，即時解析譜面擁有的配置特徵並推估整體難度。

- **十大配置偵測分類**：
  - **物量體力 (`Density`)**：平均密度、12 秒持續高壓密度 (P85)、物件總數與各音符種類分佈。
  - **爆發交互 (`Burst`)**：2 秒瞬間峰值速度、高速交互連段與 16 分以上極速連打。
  - **散打亂點 (`Scatter`)**：排除二鍵交互與單向掃鍵後的高速多點不規則散打與大跨距散打。
  - **掃鍵輪轉 (`Sweep`)**：順／逆時針圓周掃鍵連段偵測與最長連掃長度。
  - **縱連連打 (`Jack`)**：同鍵連擊、高速縱連與最長連打次數。
  - **錯位雙押 (`Displacement`)**：連續雙押異位切分、高速雙單切換、非對稱雙押與大跨度快跳。
  - **反手交錯 (`Cross Hand`)**：結合手順引擎偵測同時押反手、鎖手強制反手、動態交錯與深跨半場擊打。
  - **手順動線 (`Hand Flow`)**：單手高速跨區跳鍵、極高速長距離移位、鎖手單打與 P90 手部移動速率，並評估人體工學**手順流暢度 (%)** 與左右手比例。
  - **星星陣型 (`Star Matrix`)**：滑星數量、並發重疊星星、同時多星、高速／接力滑星與星中擊打（Tap during Slide）。
  - **複合技術 (`Tech`)**：壓鍵複合（Hold Overlap）、Touch 密度、同時押與絕讚分布。
- **依配置與手順流暢度推估整體難度**：採用經 6,800+ 份配對 `data.json` 官方定數之 `maidata` 譜面校準的模型，結合反手、散打與手順流暢度修正推估定數與等級（Lv.1 ~ 15），並與 `&lv_X` 標記難度對照。
- **互動式非雷達視覺化面板**：支援精簡膠囊收合、拖曳定位、點擊配置峰值時間直接跳轉播放進度 (`playback:seek`)，以及全曲 48 段配置強度時間軸。

---

## 打包與安裝方式

### 1. 建置 WERP 儲存庫（推薦）

執行建置腳本，自動將所有擴充程式打包為 `.zip` 至 `Extensions/` 並計算 SHA-256 更新 `index.json`：

```powershell
.\scripts\build-repo.ps1
```

發布至 GitHub Pages 後，可在 Web mai Chart X 的「擴充程式來源」中加入以下索引網址：

```text
https://<你的帳號>.github.io/wmcx-exd-sus/index.json
```

### 2. 單獨打包指定擴充為 `.zip`

```powershell
# 打包根目錄擴充（手順解析引擎）
.\scripts\pack.ps1

# 打包譜面配置指示器
.\scripts\pack.ps1 -ExtensionDir "packages\pattern-indicator"
```

### 3. 安裝至 Web mai Chart X

1. 開啟 Web mai Chart X 編輯器。
2. 點擊頂欄右側拼圖圖示 → **管理擴充程式**。
3. 透過 WERP 儲存庫索引網址訂閱，或點擊右下角 **匯入擴充程式** 選取 `Extensions/` 下的 `.zip` 檔案並確認授權啟用。

## 開發與測試

使用 Node.js 內建測試執行器驗證所有擴充程式、安全性規範與 WERP 索引規範：

```bash
node --test tests/*.test.mjs
```
