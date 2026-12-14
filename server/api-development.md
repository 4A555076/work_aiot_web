# AIOT API 開發規範

新增或修改 API 前，先確認 HTTP 方法、路由、參數來源、授權範圍和回應欄位，再同步更新 Swagger 與前端呼叫。

## 路由與參數

| 用途 | HTTP 方法 | 參數來源 |
| --- | --- | --- |
| 查詢清單、明細、歷史資料 | GET | 資源識別用 path，篩選條件用 query |
| 建立資料或執行動作 | POST | path、JSON body |
| 部分更新 | PATCH | path、JSON body |
| 刪除 | DELETE | path |

- 路由使用資源名稱並沿用既有命名，例如 `/projects/:PJID/stations/:STID`。前端 Axios 的 GET 查詢參數用 `api.get(url, { params })`。
- 預先確認既有呼叫端。路由、HTTP 方法或參數位置有變動時，一併更新前端和 Swagger。

## 驗證與授權

1. 需要登入的路由加上 `verifyToken`，使用 `String(req.user?.ID ?? '').trim()` 取得使用者 ID。缺少必要的登入資訊回傳 401。
2. 資料庫連線前驗證參數。文字參數檢查型別並去除首尾空白。數字 query 先確認是非空字串，再以 `Number()` 轉換並檢查有限值、整數及範圍。日期區間需確認起訖有效，且開始時間不晚於結束時間。
3. 在 SQL 查詢限制資料範圍。AIOT SQL Server 可透過 Linked Server 查 WebAIOT 時，使用單一 `getConnection('AIOT')` 並以 `EXISTS` 篩選授權。測站權限須依專案及全站、區間或指定清單判斷。
4. 清單查詢以授權範圍內的結果回傳，沒有符合條件的資料時回傳空陣列。需要存取特定資源且已確認沒有權限時回傳 403。

## SQL 與回應

- 使用 `.input()` 綁定參數，並依 SQL 欄位或運算選擇 `sql.VarChar`、`sql.Int`、`sql.Float` 等型別。可選條件需要在 SQL 判斷是否提供時，將未提供的值綁為 `null`。
- 在 SQL 完成篩選、排序及筆數限制，查詢明確列出回傳欄位。有限制筆數或分頁時，加入可穩定排序的欄位。
- 例外時記錄 HTTP 方法、URL 和錯誤訊息。對外回傳固定的 500 格式。

| 狀態碼 | 回應 |
| --- | --- |
| 200 | `{ success: true, data: ... }` |
| 400 | `{ success: false, message: 'Bad request' }` |
| 401 | `{ success: false, message: 'Unauthorized' }`，Token 過期由中介層回傳 `Token expired` |
| 403 | `{ success: false, message: 'Forbidden' }` |
| 500 | `{ success: false, message: 'Internal server error' }` |

## Swagger 與驗證

- Swagger 註解放在路由上方。文件路徑包含 `/aiot`，路由宣告使用掛載後的相對路徑。
- 沿用資源對應的 `tags`，填寫 `summary`、參數位置、型別、必填條件與範例。需要登入時宣告 `bearerAuth`。
- 明列成功回應欄位與此路由實際回傳的錯誤狀態。參數有互斥、擇一或優先順序時，在描述寫清楚。
- 完成後檢查 Swagger 可以解析，並驗證正常請求、無資料、無效參數、未登入、權限與資料庫錯誤等適用情境。
