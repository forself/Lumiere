# 從 Git 倉庫還原本機開發環境

這份說明以公開倉庫內容建立開發環境，不依賴先前的移轉執行檔。使用者圖片、輸出場景、SAM 等私用模型權重與本機憑證另行管理。公開隨附的釘版 Hand Landmarker 手勢模型是明確例外，範圍見下文。

## 固定來源

| 項目 | 固定依據 |
| --- | --- |
| B4A 上游 | https://github.com/forself/Bricks4Agent.git |
| B4A commit | `aa78b47caf0488a646e7bd15eabf0fd2f235606c` |
| B4A tree | `8bb89f57e6fef6d0dd76c57cea20cf0406ac127e`，見 `b4a.lock.json` |
| npm 套件 | `package-lock.json`；使用 `npm ci` |
| 手機手勢模型 | Hand Landmarker `float16/1`；模型、模型卡、完整第三方授權及 SHA-256 見[手勢素材目錄](../src/frontend/assets/phone-hands/README.md) |

本次工作機可執行 Node.js `22.13.0`、npm `11.4.2`。這是可重現環境紀錄，不代表倉庫會自動安裝 Node.js 或 npm。建置使用 Node 的 VM Modules，npm 腳本已帶入 `--experimental-vm-modules`。

## 還原 B4A 執行庫

先 clone Lumiere 並進入其根目錄。以下假設同層尚無 `Bricks4Agent`；若已有，確認來源與固定版本一致即可。

```powershell
git clone https://github.com/forself/Bricks4Agent.git ../Bricks4Agent
git -C ../Bricks4Agent checkout --detach aa78b47caf0488a646e7bd15eabf0fd2f235606c
git -C ../Bricks4Agent rev-parse 'HEAD^{tree}'
Set-Content -LiteralPath .b4a-root -Encoding ascii -Value '../Bricks4Agent'
node scripts/sync-lib.mjs
```

`rev-parse` 應輸出上表 tree。同步腳本要求該 tree 與乾淨的來源工作區相符，然後複製三個 B4A 執行庫至 `lib/`。`lib/` 是可重建的來源複本，不入 Git，也不可手改。

macOS／Linux 的步驟相同，僅以以下指令取代 PowerShell 的 `Set-Content`：

```sh
printf '%s\n' '../Bricks4Agent' > .b4a-root
```

`.b4a-root` 是被忽略的本機路徑檔。解析器也支援 `B4A_ROOT` 環境變數，但目前完整驗證腳本會直接讀取 `.b4a-root`，因此仍須建立這個檔案。使用非同層來源時，將其中一行換成該 B4A 副本的有效路徑。

日常維護 B4A 本身時可參考 `scripts/dev-link.mjs`，但本案預設驗證要求 `lib/` 為實際複本，故此安裝流程使用 `sync-lib.mjs`。更換 B4A 版本須審查與更新 lock，不應只為讓檢查通過而執行重新釘版。

## 安裝、檢查與啟動

```powershell
npm ci
npm run check
npm run dev
```

進入 http://127.0.0.1:8137/src/frontend/index.html 。設計工坊、巡覽及採集頁分別為 `#/design`、`#/tour`、`#/capture`。`npm run dev` 會先產生獨立網頁執行包；停止服務使用 `Ctrl+C`。

若需換埠：

```powershell
$env:LUMIERE_PORT='8138'
npm run dev
```

POSIX shell 可使用 `LUMIERE_PORT=8138 npm run dev`。僅監聽本機回環位址；它不是已發布的網站，也不是頭戴裝置可直接連入的遠端網址。

## 哪些檔案應重新產生

- `lib/`：由已釘版的 B4A 同步。
- `node_modules/`：由 `npm ci` 安裝。
- `src/frontend/tour/standalone-runtime.json`：執行 `npm run build:standalone` 建立；前端、B4A 定義或相關 CSS 修改後也須重建。
- `src/frontend/runtime/scene-document-runtime.json`：由同一個 `npm run build:standalone` 建立，供完整場景與單檔匯出使用。
- `output/`／`dist/` 等產物：按所需匯出或生成腳本建立，不是 clone 後應已存在的輸入。

手機手勢的 `src/frontend/assets/phone-hands/hand_landmarker.task`、`model-card.pdf`、`LICENSE` 與 `NOTICE` 隨公開倉庫提供。模型固定為官方 Hand Landmarker `float16/1`，不在啟動時改抓浮動版本。`npm ci` 還原釘版 `@mediapipe/tasks-vision` 的 JavaScript、WebAssembly 與套件授權；不必將 `node_modules/` 放進 Git。單一網頁的執行包由建置流程嵌入所需模型、程式及第三方聲明。

這個例外僅涵蓋上述公開手勢素材。SAM 等額外視覺模型試驗環境、其私用權重、虛擬環境、存取憑證與使用者照片仍不納入 Git。特定圖面／街景重建腳本若要求本機附件，須由使用者自行提供；倉庫不承諾包含這些原始素材。手勢目錄中的第三方授權不會替整個 Lumiere 專案新增軟體授權。

## 驗證界線

`npm run check` 檢查語法、定義、匯入、依賴及 B4A 三庫內容一致性。`npm run check:standalone` 檢查執行包與匯出契約。其他領域入口見 `package.json`；需要本機來源或先前輸出檔案的腳本不應當成無輸入的通用測試。

可載入的生成模型、元件配置、材質與範例所需附件集中於 `demos/`，其清單、雜湊與載入方式見 `demos/example-index.json`。原始住宅／公寓平面圖及其內嵌影像不隨這些範例提交；生成模型則保留。歷史文件引用的重複輸出、除錯快取或畫面證據未全部複製，也不代表已完成實體裝置驗收。
