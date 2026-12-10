# 國立臺北大學三峽校區正門

在 Lumiere 設計器或導覽頁載入 `ntpu-gate.building.json`。本例是大學路與學勤路周邊的可編輯原生街段，不含 Google 街景影像或線上地圖。

七項通用戶外元件（柏油路、鋪磚人行道、草地、行道樹、路燈、入口標示及植栽分隔島）與十五棟依輪廓建模的建物都在設計器的戶外素材分類。材質花紋與立面在本機繪製，不需要下載貼圖。

幾何來源：[© OpenStreetMap contributors，ODbL](https://www.openstreetmap.org/copyright)。擷取範圍和原始 way ID 見 [ntpu-survey.js](../../src/frontend/sources/ntpu-survey.js)。道路寬度、缺少紀錄的樓高、建築立面和植栽為推估；非實測數位模型。學校名稱指新北市三峽的國立臺北大學，不是國立臺北商業大學或國立臺灣大學。

從專案根目錄執行 `node tests/ntpu-street.mjs`，可核對範例與目前產生器一致。
