# AIOT 後端

## 技術棧

| 項目 | 專案使用方式 |
| --- | --- |
| 執行環境 | Node.js、npm、CommonJS |
| HTTP API | Express 4，API 前綴為 `/aiot` |
| 資料庫 | Microsoft SQL Server，透過 `mssql` 使用連線池 |
| 身份驗證 | `jsonwebtoken` 驗證 Bearer JWT |
| API 文件 | `swagger-jsdoc` 產生規格，`swagger-ui-express` 提供 Swagger UI |
| IIS 部署 | `web.config` 透過 iisnode 將請求交給 `index.js` |

## 目錄結構

| 路徑 | 職責 |
| --- | --- |
| `index.js` | 啟動 Express、掛載 API 與 Swagger UI |
| `routes/` | API 路由、參數驗證、權限檢查與查詢 |
| `middleware/` | 共用中介層，例如 JWT 驗證 |
| `databaseConfig.js`、`db/pool.js` | SQL Server 設定與連線池 |
| `config/`、`constants/` | Swagger 設定、共用常數及代碼對照 |
| `utils/` | 日期、顯示格式、圖表及報表資料處理 |

## 本機啟動

在 `server/` 建立 `.env`，依下方表格填入開發環境設定。請勿提交實際帳密或 JWT 金鑰。

```powershell
cd server
npm ci
npm start
```

| 環境變數 | 用途 |
| --- | --- |
| `port` | HTTP 監聽埠，預設 `4000` |
| `JWT_TOKEN` | JWT 簽發與驗證金鑰，驗證中介層要求至少 32 字元 |
| `AIOTUSER`、`AIOTPASSWORD`、`AIOTSERVER`、`AIOTDATABASE` | `AIOT` 連線的帳號、密碼、伺服器與資料庫 |
| `WEBAIOTUSER`、`WEBAIOTPASSWORD`、`WEBAIOTSERVER`、`WEBAIOTDATABASE` | `WebAIOT` 連線設定 |
| `IOTUSER`、`IOTPASSWORD`、`IOTSERVER`、`IOTDATABASE` | `IOT` 連線設定 |

## 資料庫連線

`databaseConfig.js` 定義三組 SQL Server 連線。`db/pool.js` 的 `getConnection(name)` 在首次使用時建立連線池，後續查詢重用同一組連線池。省略名稱時使用 `AIOT`。

部分公開測站 API 使用 `AIOT` 連線查詢 `[OPENDATA].[dbo].[dTAQMNT60]`，所用帳號須有對應的跨資料庫讀取權限。HTTP 服務啟動後，首次呼叫相關 API 才會觸發該組資料庫連線。

## Swagger

預設本機網址為 [http://localhost:4000/aiot/api-docs](http://localhost:4000/aiot/api-docs)。自訂 `port` 時，請使用對應的連接埠開啟頁面。

[`config/swagger.js`](config/swagger.js) 掃描 `routes/` 的 `@swagger` 註解並產生規格。`openapi: "3.0.0"` 是這份規格的格式版本，`info.version: "1.0.0"` 是專案在 API 文件中標示的版本。Swagger UI 負責呈現規格並提供試送請求的介面。

測試需登入的端點時，先呼叫 `POST /aiot/user/login` 取得 JWT，再用 Swagger UI 的 **Authorize** 輸入 token。

Swagger UI 的 **Try it out** 會使用規格中的 `servers` 網址。由於 `index.js` 先載入 Swagger 設定，再載入 `.env`，只在 `.env` 設定自訂埠時，Swagger 的請求網址仍可能指向 `localhost:4000`。若要在本機使用自訂埠試送請求，啟動前可在 PowerShell 設定 `$env:port = '4100'`。部署到 IIS 時，須另外確認規格中的 `servers` 網址是否指向實際 API。

## 部署與維護

IIS 透過 [web.config](web.config) 將請求交給 iisnode 執行 `index.js`。部署時使用該環境的資料庫與 JWT 設定，並依 IIS 應用程式的掛載路徑確認對外 API 和 Swagger 網址。

部署後可先確認 Swagger UI 能開啟，再以測試帳號呼叫需要 JWT 的查詢端點，確認登入、資料庫連線和權限行為。資料庫連線問題可從服務日誌的 `[DB Connection Failed]` 和 `[DB Pool Error]` 判斷受影響的連線名稱。

## 排程

目前 `server/` 未註冊背景排程。圖表及報表會在收到 API 請求時查詢既有資料。部署環境若另外設有資料匯入或維護排程，其執行頻率與設定以部署端為準。

## 開發規範

### API 路由

- 新增或重構 API 時，先對照同一檔案內功能相近的路由，沿用既有的參數驗證、資料庫連線和回應格式。
- 新增查詢 API 使用 GET。資源識別碼從 `req.params` 取得，查詢條件從 `req.query` 取得。POST、PUT、PATCH 的 JSON 欄位從 `req.body` 取得。既有查詢端點仍有 POST 路由，改動方法時須同步處理呼叫端。
- 需登入的路由使用 `verifyToken`。自有測站須驗證專案與測站權限。圖表及報表查詢優先沿用 `getStationChartData`，並依既有角色規則只向 ERP 帳號提供 Count 欄位。
- SQL Server 查詢使用既有的 `getConnection` 和 `.request().input().query()`。使用者輸入透過 SQL 參數傳入。需動態選取欄位時，只採用程式內的測項設定。
- 必填字串先檢查型別及去除空白後是否有值。日期查詢沿用 `commonUtils.js` 的 `formatDate`，依 API 所需精度驗證並格式化起訖時間。
- 查詢成功依端點合約回傳 `{ success: true, data }`。錯誤使用 `{ success: false, message }`，並以 `return res.status(...).json(...)` 結束處理。
- 變更路徑、方法或參數時，同步更新前端 API 函式及實際呼叫端。

### 後端常數

- 已定義的固定值、代碼對照、測項清單與固定分級區間，統一放在 `server/constants/index.js` 並匯出。
- 路由及工具函式從 `../constants` 匯入並重用現有定義。新增或調整固定設定時，直接更新集中定義。

### 圖表與報表

- 歷史圖表及報表的自有測站路徑使用 `/analytics/:PJID/:STID/...`，公開測站使用 `/epa/analytics/:STID/...`。即時看板仍使用 `/stations/dashboard/realtime` 和 `/open-data/dashboard/realtime`。對外 API 與 Swagger 路徑均包含 `/aiot`。
- 路由完成驗證、權限檢查及查詢後，將資料交由 `server/utils/chartUtils.js` 中對應的圖表或報表函式處理。共用的日期、化學式及小數格式化沿用 `server/utils/commonUtils.js`。
- EPA 測項定義由 `server/constants/index.js` 匯出的 `EPA_MODELS` 提供。公開測站月報按測項代碼、名稱或完整標籤比對。
- 多選測項以 `const selectedModelTypes = modelTypes === undefined ? [] : [modelTypes].flat();` 接收單值或陣列，再驗證每個值的型別。GET 查詢可重複傳入同名的 `modelTypes` 參數。
- 月報使用 `formatMonthlyReportData` 計算每日平均，依日期升冪輸出，並以 `null` 補齊缺日及缺值。維持各報表現有的日期格式和小數位數。

### Swagger 文件規範

- 在路由上方以 `/** @swagger ... */` 記錄 API。使用含 `/aiot` 的完整路徑、實際 HTTP 方法、功能對應的 tag，以及繁體中文的摘要與說明。
- JWT 驗證使用 `security` 下的 `bearerAuth: []`。路徑參數用 `in: path` 且標記必填，GET 查詢條件用 `in: query`，JSON 請求內容用 `requestBody`。
- 文件列出參數的型別、必填規則、說明及適當的範例。回應欄位、型別與狀態碼須和實作一致。

| HTTP 狀態 | `message` | Swagger 說明 |
| --- | --- | --- |
| 400 | `Bad request` | 請求參數錯誤 |
| 400 | `Invalid date range` | 開始時間不得晚於結束時間 |
| 401 | `Unauthorized` | 身份驗證錯誤 |
| 401 | `Token expired` | 身份驗證權杖已過期 |
| 403 | `Forbidden` | 沒有操作或存取該資源的權限 |
| 404 | `Not found` | 查無指定資源 |
| 409 | `Conflict` | 資料衝突 |
| 500 | `Internal server error` | 伺服器錯誤 |

### 修改後驗證

- 以 `node --check` 檢查修改的 JavaScript，並以 `git diff --check` 檢查差異。
- `server/package.json` 的 `npm test` 目前是預留指令，後端尚未配置自動化測試套件。
- 修改 Swagger 後，用專案的 `swagger-jsdoc` 搭配 `failOnErrors: true` 解析受影響的路由，確認方法、參數和回應確實出現在產生的規格中。
- 修改報表計算時，驗證有資料、缺值及空資料的輸出。需要 SQL Server 才能驗證的查詢，在回報中註明實際驗證範圍。
