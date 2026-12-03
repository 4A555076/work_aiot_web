const express = require('express');
const router = express.Router();
const sql = require('mssql');
const { getConnection } = require('../db/pool');
const { verifyToken } = require('../middleware/authMiddleware');
const {
  formatChemicalFormula,
  formatTruncateDecimal,
  formatDate 
} = require('../utils/commonUtils');
const {
  formatLineChartData,
  parseBoxplotChartOptions,
  formatBoxplotChartData,
  formatHeatmapChartData,
  formatWindRoseChartData,
  formatWindVectorChartData,
  formatTableReportData,
  formatDailyReportData,
  formatMonthlyReportData,
} = require('../utils/chartUtils');

const EPA_MODELS = [
  { value: 'SO2', name: '二氧化硫', label: '二氧化硫 SO₂ (ppm)', unit: 'ppm' },
  { value: 'NO', name: '一氧化氮', label: '一氧化氮 NO (ppm)', unit: 'ppm' },
  { value: 'NO2', name: '二氧化氮', label: '二氧化氮 NO₂ (ppm)', unit: 'ppm' },
  { value: 'NOx', name: '氮氧化物', label: '氮氧化物 NOₓ (ppm)', unit: 'ppm' },
  { value: 'CO', name: '一氧化碳', label: '一氧化碳 CO (ppm)', unit: 'ppm' },
  { value: 'O3', name: '臭氧', label: '臭氧 O₃ (ppm)', unit: 'ppm' },
  { value: 'CO2', name: '二氧化碳', label: '二氧化碳 CO₂ (ppm)', unit: 'ppm' },
  { value: 'CH4', name: '甲烷', label: '甲烷 CH₄ (ppm)', unit: 'ppm' },
  { value: 'NMHC', name: '非甲烷碳氫化合物', label: '非甲烷碳氫化合物 NMHC (ppm)', unit: 'ppm' },
  { value: 'THC', name: '總碳氫化合物', label: '總碳氫化合物 THC (ppm)', unit: 'ppm' },
  { value: 'PM10', name: '懸浮微粒', label: '懸浮微粒 PM₁₀ (μg/m³)', unit: 'μg/m³' },
  { value: 'PM25', name: '細懸浮微粒', label: '細懸浮微粒 PM₂.₅ (μg/m³)', unit: 'μg/m³' },
  { value: 'WS', name: '風速', label: '風速 WS (m/s)', unit: 'm/s' },
  { value: 'WD', name: '風向', label: '風向 WD (degrees)', unit: 'degrees' },
  { value: 'AMB_TEMP', name: '環境溫度', label: '環境溫度 TMP (°C)', unit: '°C' },
  { value: 'SHELT_TEMP', name: '測站溫度', label: '測站溫度 TMP (°C)', unit: '°C' },
  { value: 'RH', name: '相對濕度', label: '相對濕度 RH (%)', unit: '%' },
  { value: 'PRESSURE', name: '大氣壓力', label: '大氣壓力 PRES (hPa)', unit: 'hPa' },
  { value: 'UVB', name: '紫外線', label: '紫外線 UVB (UVI)', unit: 'UVI' },
  { value: 'RAINFALL', name: '雨量', label: '雨量 RF (mm)', unit: 'mm' },
  { value: 'RAIN_INT', name: '降雨強度', label: '降雨強度 RAIN_INT (mm/hr)', unit: 'mm/hr' },
  { value: 'PH_RAIN', name: '酸雨', label: '酸雨 pH', unit: '' },
  { value: 'RAIN_COND', name: '雨水導電度', label: '雨水導電度 RAIN_COND (μS/cm)', unit: 'μS/cm' },
  { value: 'WST10Vct', name: '10 分鐘平均風速', label: '10 分鐘平均風速 (m/s)', unit: 'm/s' },
  { value: 'WDT10Vct', name: '10 分鐘平均風向', label: '10 分鐘平均風向 (degrees)', unit: 'degrees' },
  { value: 'O3h8', name: '臭氧 8 小時平均', label: '臭氧 8 小時平均 (ppm)', unit: 'ppm' },
  { value: 'PM25h24', name: 'PM2.5 24 小時移動平均', label: 'PM2.5 24 小時移動平均 (μg/m³)', unit: 'μg/m³' },
  { value: 'PM10h24', name: 'PM10 24 小時移動平均', label: 'PM10 24 小時移動平均 (μg/m³)', unit: 'μg/m³' },
  { value: 'PSI', name: 'PSI', label: '空氣污染指標 PSI', unit: '' },
  { value: 'AQI', name: 'AQI', label: '空氣品質指標 AQI', unit: '' },
];

const getStationChartData = async ({
  PJID,
  STID,
  ID,
  role,
  type,
  startDateTime,
  endDateTime,
}) => {
  const aiotDb = await getConnection('AIOT');

  const query = `
    SELECT
        A.[ProjID],
        B.[PJName_TW],
        A.[STID],
        A.[IIT],
        A.[Desc]
    FROM [AIOT].[dbo].[ctrlStation] A
    INNER JOIN [AIOT].[dbo].[ctrlProject] B
        ON A.[ProjID] = B.[PJID]
    WHERE A.[ProjID] = @PJID
      AND A.[STID] = @STID
      AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] C
          WHERE C.[ID] = @ID
            AND C.[ENABLE] = 1
            AND C.[PROJID] = A.[ProjID]
            AND (
                C.[ALL] = 1
                OR (
                    C.[ST_STID] IS NOT NULL
                    AND C.[ED_STID] IS NOT NULL
                    AND A.[STID] BETWEEN C.[ST_STID] AND C.[ED_STID]
                )
                OR A.[STID] IN (
                    SELECT TRIM(value)
                    FROM STRING_SPLIT(C.[IN_STID], ',')
                )
            )
      );
  `;

  const result = await aiotDb
    .request()
    .input('ID', sql.VarChar, ID)
    .input('PJID', sql.VarChar, PJID)
    .input('STID', sql.VarChar, STID)
    .query(query);

  if (result.recordset.length === 0) return null;

  const query2 = `
    SELECT B.*
    FROM [AIOT].[dbo].[ctrlStation] A
    INNER JOIN [AIOT].[dbo].[cfgModel] B
      ON A.[Model] = B.[Model]
    WHERE A.[ProjID] = @PJID
      AND A.[STID] = @STID
  `;

  const result2 = await aiotDb
    .request()
    .input('PJID', sql.VarChar, PJID)
    .input('STID', sql.VarChar, STID)
    .query(query2);

  const modelRow = result2.recordset[0] || {};

  const models = Array.from({ length: 8 }, (_, i) => i + 1)
    .flatMap((i) => {
      const name = formatChemicalFormula(modelRow[`ParName${i}`]?.trim(), 'subscript');
      if (!name) return [];

      const unit = modelRow[`ParUnit${i}`] || '';

      const items = [{
        value: `Value${i}`,
        name,
        label: unit ? `${name} (${unit})` : name,
        unit,
      }];

      if (role === 'ERP') {
        items.push({
          value: `Count${i}`,
          name: `${name} Count`,
          label: `${name} Count`,
          unit: '',
        });
      }

      return items;
    });

  const query3 = `
    EXEC dbo.GetData
      @STID = @STID,
      @PROJID = @PJID,
      @FDATE = @startDateTime,
      @TDATE = @endDateTime,
      @TYPE = @type
  `;

  const result3 = await aiotDb
    .request()
    .input('STID', sql.VarChar, STID)
    .input('PJID', sql.VarChar, PJID)
    .input('type', sql.VarChar, type)
    .input('startDateTime', sql.VarChar, startDateTime)
    .input('endDateTime', sql.VarChar, endDateTime)
    .query(query3);

  return {
    models,
    rows: result3.recordset,
  };
};

// Dashboard
router.post('/stations/dashboard/realtime', verifyToken, async (req, res) => {
  const { PJID, STID, type = 'T01' } = req.body;
  const { role } = req.user;

  if (!PJID || !STID) {
    return res.status(400).json({
      success: false,
      message: 'PJID 與 STID 為必填欄位。',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');

    const realtimeType = ['T01', 'T05', 'T60'].includes(type) ? type : 'T01';

    const query = `
      SELECT B.*
      FROM [AIOT].[dbo].[ctrlStation] A
      INNER JOIN [AIOT].[dbo].[cfgModel] B
        ON A.Model = B.Model
      WHERE A.ProjID = @PJID
        AND A.STID = @STID
    `;
    const result = await aiotDb
      .request()
      .input('PJID', sql.VarChar, PJID)
      .input('STID', sql.VarChar, STID)
      .query(query);

    const modelRow = result.recordset[0] || {};

    const models = Array.from( { length: 8 }, (_, offset) => offset + 1 ).flatMap((index) => {
      const name = formatChemicalFormula(modelRow['ParName' + index], "subscript");

      if (!name) return [];

      const valueModel = {
        value: 'Value' + index,
        name,
        label: modelRow['ParUnit' + index]
          ? `${name} (${modelRow['ParUnit' + index]})`
          : name,
        unit: modelRow['ParUnit' + index] || '',
      };

      const countModel = {
        value: 'Count' + index,
        name: name + ' Count',
        label: name + ' Count',
        unit: '',
      };

      return role === 'ERP'
        ? [valueModel, countModel]
        : [valueModel];
    });

    // 各資料類型的時間間隔
    const intervalMs = {
      T01: 1 * 60 * 1000,
      T05: 5 * 60 * 1000,
      T60: 60 * 60 * 1000,
    }[realtimeType];

    const now = new Date();
    const endDateTime = new Date(now);

    if (realtimeType === 'T01') {
      endDateTime.setSeconds(0, 0);
    } else if (realtimeType === 'T05') {
      endDateTime.setMinutes( Math.floor(endDateTime.getMinutes() / 5) * 5, 0, 0 );
    } else if (realtimeType === 'T60') {
      endDateTime.setMinutes(0, 0, 0);
    }

    endDateTime.setTime( endDateTime.getTime() - intervalMs );

    const startDateTime = new Date( endDateTime.getTime() - intervalMs * 4 );
    const toLocalISO = (date) => new Date( date.getTime() - date.getTimezoneOffset() * 60000 ).toISOString().slice(0, -1);
    const startStr = toLocalISO(startDateTime);
    const endStr = toLocalISO(endDateTime);

    const query2 = `
      EXEC dbo.GetData
        @STID = @STID,
        @PROJID = @PJID,
        @FDATE = @startDateTime,
        @TDATE = @endDateTime,
        @TYPE = @type
    `;

    const result2 = await aiotDb
      .request()
      .input('STID', sql.VarChar, STID)
      .input('PJID', sql.VarChar, PJID)
      .input('startDateTime', sql.VarChar, startStr)
      .input('endDateTime', sql.VarChar, endStr)
      .input('type', sql.VarChar, realtimeType)
      .query(query2);

    const realtimeRows =
      role === 'ERP'
        ? result2.recordset
        : result2.recordset.map((sourceRow) =>
            Object.fromEntries(
              Object.entries(sourceRow).filter(
                ([key]) => !key.startsWith('Count')
              )
            )
          );
    const modelKeys = new Set(models.map(({ value }) => value));
    const realtime = realtimeRows.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          modelKeys.has(key) ? formatTruncateDecimal(value, 1, false) : value,
        ])
      )
    );

    return res.status(200).json({
      success: true,
      data: {
        models,
        realtime,
        realtimeType,
        isEPA: false,
      },
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error);

    res.status(500).json({
      success: false,
      message: '伺服器錯誤',
      error: error.message,
    });
  }
});


/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/line:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢測站歷史趨勢資料
 *     description: 根據指定的測站、資料類型及時間區間，查詢歷史趨勢資料。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         description: 專案編號
 *         schema:
 *           type: string
 *         example: "108023"
 *       - in: path
 *         name: STID
 *         required: true
 *         description: 測站編號
 *         schema:
 *           type: string
 *         example: "8000316"
 *       - in: query
 *         name: type
 *         required: true
 *         description: 資料類型
 *         schema:
 *           type: string
 *         example: "T60"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         schema:
 *           type: string
 *         example: "2026-11-01 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         schema:
 *           type: string
 *         example: "2026-11-01 23:59"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             description: 測項資料欄位名稱
 *                             example: "Value1"
 *                           name:
 *                             type: string
 *                             description: 測項名稱
 *                             example: "SO₂"
 *                           label:
 *                             type: string
 *                             description: 測項名稱及單位
 *                             example: "SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             description: 測項單位
 *                             example: "ppm"
 *                     line:
 *                       type: object
 *                       additionalProperties:
 *                         type: array
 *                         items:
 *                           type: array
 *                           minItems: 2
 *                           maxItems: 2
 *                           items:
 *                             type: number
 *                             nullable: true
 *                       example:
 *                         Value1:
 *                           - [1793462400000, 12.3]
 *                           - [1793462700000, 12.5]
 *                         Value2:
 *                           - [1793462400000, 8.1]
 *                           - [1793462700000, 8.3]
 *                     history:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           Date_Time:
 *                             type: string
 *                             description: 資料時間
 *                             example: "2026-11-01 00:00:00"
 *                         additionalProperties: true
 *                       example:
 *                         - Date_Time: "2026-11-01 00:00:00"
 *                           Value1: 12.345
 *                           Value2: 8.123
 *                         - Date_Time: "2026-11-01 00:05:00"
 *                           Value1: 12.567
 *                           Value2: 8.345
 *       400:
 *         description: 請求參數錯誤 || 開始時間不得晚於結束時間
 *       401:
 *         description: 身份驗證錯誤
 *       403:
 *         description: 沒有查詢該事件的權限
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/analytics/:PJID/:STID/line', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { type, startDateTime, endDateTime } = req.query ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };
  
  if (![PJID, STID, type, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedType = type.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

    if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  try {
      const result = await getStationChartData({
        PJID: trimmedPjid,
        STID: trimmedStid,
        ID: userId,
        role: userRole,
        type: trimmedType,
        startDateTime: formattedStart,
        endDateTime: formattedEnd,
      });

      if (!result) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden',
        });
      }

      const { models, rows } = result; 
      const decimalPlaces = String(PJID) === '200209' ? 2 : 1;
      
      const { line, rows: history } = formatLineChartData(
        rows,
        models,
        decimalPlaces
      );
      
      return res.status(200).json({
        success: true,
        data: { models, line, history }
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/boxplot:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢測站歷史盒鬚圖資料
 *     description: 根據指定的測站、資料類型及時間區間，查詢歷史盒鬚圖資料。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "200209"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "3100075"
 *       - in: query
 *         name: type
 *         required: true
 *         schema:
 *           type: string
 *         description: 資料類型
 *         example: "T01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:42"
 *       - in: query
 *         name: timeGroup
 *         required: true
 *         schema:
 *           type: string
 *           enum: [hour, day, week, month]
 *         description: 時間分組方式
 *         example: "day"
 *       - in: query
 *         name: lower
 *         required: true
 *         schema:
 *           type: number
 *           minimum: 0
 *           maximum: 50
 *           exclusiveMaximum: true
 *         description: 下百分位數
 *         example: 25
 *       - in: query
 *         name: upper
 *         required: true
 *         schema:
 *           type: number
 *           minimum: 50
 *           exclusiveMinimum: true
 *           maximum: 100
 *         description: 上百分位數
 *         example: 75
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "Value1"
 *                           name:
 *                             type: string
 *                             example: "SO₂"
 *                           label:
 *                             type: string
 *                             example: "SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             example: "ppm"
 *                     boxplots:
 *                       type: object
 *                       description: 各測項的盒鬚圖資料
 *                       additionalProperties:
 *                         type: object
 *                         properties:
 *                           categories:
 *                             type: array
 *                             description: 時間分組標籤
 *                             items:
 *                               type: string
 *                           data:
 *                             type: array
 *                             description: 各組盒鬚圖數值，依序為最小值、下百分位數、中位數、上百分位數、最大值
 *                             items:
 *                               type: array
 *                               minItems: 5
 *                               maxItems: 5
 *                               items:
 *                                 type: number
 *                           outliers:
 *                             type: array
 *                             description: 離群值資料，格式為 [分組索引, 數值]
 *                             items:
 *                               type: array
 *                               minItems: 2
 *                               maxItems: 2
 *                               items:
 *                                 type: number
 *                       example:
 *                         Value1:
 *                           categories:
 *                             - "2026-11-23"
 *                           data:
 *                             - [10.2, 12.3, 15.5, 18.7, 21.4]
 *                           outliers:
 *                             - [0, 30.5]
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       403:
 *         description: 沒有查詢該事件的權限
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/analytics/:PJID/:STID/boxplot', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { type, startDateTime, endDateTime, timeGroup, lower, upper } = req.query ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![PJID, STID, type, startDateTime, endDateTime, timeGroup, lower, upper].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedType = type.trim();
  const trimmedTimeGroup = timeGroup.trim();
  const trimmedLower = lower.trim();
  const trimmedUpper = upper.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  };

  const boxplotOptions = parseBoxplotChartOptions({
    timeGroup: trimmedTimeGroup,
    lower: trimmedLower,
    upper: trimmedUpper,
  });

  if (!boxplotOptions) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  try {
    const result = await getStationChartData({
      PJID: trimmedPjid,
      STID: trimmedStid,
      ID: userId,
      role: userRole,
      type: trimmedType,
      startDateTime: formattedStart,
      endDateTime: formattedEnd,
    });

    if (!result) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const { models, rows } = result; 

    const { boxplots } = formatBoxplotChartData(
      rows,
      models,
      boxplotOptions
    );

    return res.status(200).json({
      success: true,
      data: { models, boxplots },
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/heatmap:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢測站歷史熱點圖資料
 *     description: 根據指定的測站、資料類型及時間區間，查詢歷史熱點圖資料。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "200209"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "3100075"
 *       - in: query
 *         name: type
 *         required: true
 *         schema:
 *           type: string
 *         description: 資料類型
 *         example: "T01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:42"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "Value1"
 *                           name:
 *                             type: string
 *                             example: "SO₂"
 *                           label:
 *                             type: string
 *                             example: "SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             example: "ppm"
 *                     heatmaps:
 *                       type: object
 *                       description: 各測項的熱點圖資料
 *                       additionalProperties:
 *                         type: object
 *                         properties:
 *                           days:
 *                             type: array
 *                             description: 日期清單，依日期升冪排序
 *                             items:
 *                               type: string
 *                           data:
 *                             type: array
 *                             description: 熱點圖資料，格式為 [日期索引, 小時, 平均值]
 *                             items:
 *                               type: array
 *                               minItems: 3
 *                               maxItems: 3
 *                               items:
 *                                 type: number
 *                       example:
 *                         Value1:
 *                           days:
 *                             - "2026-11-23"
 *                             - "2026-11-24"
 *                           data:
 *                             - [0, 0, 12.3]
 *                             - [0, 1, 13.5]
 *                             - [1, 0, 11.2]
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       403:
 *         description: 沒有查詢該事件的權限
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/analytics/:PJID/:STID/heatmap', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { startDateTime, endDateTime, type } = req.query ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![PJID, STID, type, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedType = type.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  try {
      const result = await getStationChartData({
        PJID: trimmedPjid,
        STID: trimmedStid,
        ID: userId,
        role: userRole,
        type: trimmedType,
        startDateTime: formattedStart,
        endDateTime: formattedEnd,
      });

      if (!result) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden',
        });
      }

      const { models, rows } = result; 

      const heatmaps = formatHeatmapChartData(
        rows, 
        models
      );

      return res.status(200).json({ 
        success: true, 
        data: { models, heatmaps } 
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/wind-rose:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢測站歷史風瑰圖資料
 *     description: 根據指定的測站、資料類型及時間區間，查詢歷史風瑰圖資料。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "200209"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "3100075"
 *       - in: query
 *         name: type
 *         required: true
 *         schema:
 *           type: string
 *         description: 資料類型
 *         example: "T01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:42"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "Value1"
 *                           name:
 *                             type: string
 *                             example: "WS"
 *                           label:
 *                             type: string
 *                             example: "WS (m/s)"
 *                           unit:
 *                             type: string
 *                             example: "m/s"
 *                     wind:
 *                       type: object
 *                       nullable: true
 *                       description: 風瑰圖資料，無對應風向或風速測項時為 null
 *                       properties:
 *                         rose:
 *                           type: array
 *                           description: 八個風向的平均風速
 *                           minItems: 8
 *                           maxItems: 8
 *                           items:
 *                             type: number
 *                           example: [1.2, 1.5, 2.1, 1.8, 0.9, 1.3, 2.4, 1.7]
 *                         distribution:
 *                           type: array
 *                           description: 各風速級距在十六個風向的資料筆數
 *                           items:
 *                             type: object
 *                             properties:
 *                               name:
 *                                 type: string
 *                                 description: 風速級距名稱
 *                                 example: "0.5–1 m/s"
 *                               data:
 *                                 type: array
 *                                 description: 十六個風向的資料筆數
 *                                 minItems: 16
 *                                 maxItems: 16
 *                                 items:
 *                                   type: integer
 *                                 example: [2, 3, 5, 1, 0, 4, 2, 1, 3, 0, 1, 2, 4, 1, 0, 2]
 *                         total:
 *                           type: integer
 *                           description: 有效風向風速資料總筆數
 *                           example: 120
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       403:
 *         description: 沒有查詢該事件的權限
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/analytics/:PJID/:STID/wind-rose', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { startDateTime, endDateTime, type } = req.query ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![PJID, STID, type, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedType = type.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  try {
      const result = await getStationChartData({
        PJID: trimmedPjid,
        STID: trimmedStid,
        ID: userId,
        role: userRole,
        type: trimmedType,
        startDateTime: formattedStart,
        endDateTime: formattedEnd,
      });

      if (!result) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden',
        });
      }

      const { models, rows } = result;

      const wind = formatWindRoseChartData(
        rows, 
        models
      );

      return res.status(200).json({
        success: true,
        data: { models, wind },
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/wind-vector:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢測站歷史風向風速向量圖資料
 *     description: 根據指定的測站、資料類型及時間區間，查詢歷史風向風速向量圖資料。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "200209"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "3100075"
 *       - in: query
 *         name: type
 *         required: true
 *         schema:
 *           type: string
 *         description: 資料類型
 *         example: "T01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:42"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "Value1"
 *                           name:
 *                             type: string
 *                             example: "WD"
 *                           label:
 *                             type: string
 *                             example: "WD (°)"
 *                           unit:
 *                             type: string
 *                             example: "°"
 *                     wind:
 *                       type: object
 *                       nullable: true
 *                       description: 風向風速向量圖資料，無對應風向或風速測項時為 null
 *                       properties:
 *                         points:
 *                           type: array
 *                           description: 依時間升冪排序的風向風速資料
 *                           items:
 *                             type: array
 *                             description: 格式為 [Unix 毫秒時間戳記, 風速, 風向角度]
 *                             minItems: 3
 *                             maxItems: 3
 *                             items:
 *                               type: number
 *                           example:
 *                             - [1795382400000, 1.5, 90.0]
 *                             - [1795382460000, 2.3, 135.0]
 *                             - [1795382520000, 1.8, 180.0]
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       403:
 *         description: 沒有查詢該事件的權限
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/analytics/:PJID/:STID/wind-vector', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { startDateTime, endDateTime, type } = req.query ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![PJID, STID, type, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedType = type.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  };

  try {
      const result = await getStationChartData({
        PJID: trimmedPjid,
        STID: trimmedStid,
        ID: userId,
        role: userRole,
        type: trimmedType,
        startDateTime: formattedStart,
        endDateTime: formattedEnd,
      });

      if (!result) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden',
        });
      }

      const { models, rows } = result;

      const wind = formatWindVectorChartData(
        rows, 
        models
      );

      return res.status(200).json({
        success: true,
        data: { models, wind },
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/daily-report:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢測站監測日報
 *     description: 根據指定的專案、測站、測項及時間區間，查詢整點監測日報。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "200209"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "3100075"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 23:59"
 *       - in: query
 *         name: modelType
 *         required: true
 *         schema:
 *           type: string
 *         description: 測項名稱
 *         example: "PM2.5"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   description: 依 UTC 日期升冪排列的日報。查無歷史資料時回傳空陣列。
 *                   items:
 *                     type: object
 *                     description: 每筆包含 Date_Time 與 00:00～23:00 共 24 個小時欄位。未填入數值的小時為 null。
 *                     properties:
 *                       Date_Time:
 *                         type: string
 *                         format: date-time
 *                         description: 當天第一筆讀取到的資料時間（UTC）
 *                         example: "2026-11-23T00:00:00.000Z"
 *                     additionalProperties:
 *                       type: string
 *                       nullable: true
 *                       description: 小時欄位的測項值，數值以無條件捨去至小數第一位的字串表示。
 *                   example:
 *                     - Date_Time: "2026-11-23T00:00:00.000Z"
 *                       "00:00": "12.5"
 *                       "01:00": "13.2"
 *                       "02:00": null
 *                       "03:00": null
 *                       "04:00": null
 *                       "05:00": null
 *                       "06:00": null
 *                       "07:00": null
 *                       "08:00": null
 *                       "09:00": null
 *                       "10:00": null
 *                       "11:00": null
 *                       "12:00": null
 *                       "13:00": null
 *                       "14:00": null
 *                       "15:00": null
 *                       "16:00": null
 *                       "17:00": null
 *                       "18:00": null
 *                       "19:00": null
 *                       "20:00": null
 *                       "21:00": null
 *                       "22:00": null
 *                       "23:00": null
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       403:
 *         description: 沒有查詢該測站日報的權限
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/analytics/:PJID/:STID/daily-report', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { startDateTime, endDateTime, modelType } = req.query ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![PJID, STID, startDateTime, endDateTime, modelType].every(
      value => typeof value === 'string' && value.trim()
    )
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedType = modelType.trim();
  const rawStart = startDateTime.trim();
  const rawEnd = endDateTime.trim();

  const formattedStart = formatDate(rawStart, 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(rawEnd, 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  try {
    const result = await getStationChartData({
      PJID: trimmedPjid,
      STID: trimmedStid,
      ID: userId,
      role: userRole,
      type: 'T60',
      startDateTime: formattedStart,
      endDateTime: formattedEnd,
    });

    if (!result) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const { models, rows } = result;

    const modelName = formatChemicalFormula(trimmedType, 'subscript');
    const model = models.find(({ name }) => name.trim() === modelName);

    const report = formatDailyReportData(
      rows, 
      model.value
    );
    
    return res.status(200).json({
      success: true,
      data: report,
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/table:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢測站歷史資料表
 *     description: 根據專案、測站、資料類型及時間區間查詢歷史資料，並驗證測站權限。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "200209"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "3100075"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 23:59"
 *       - in: query
 *         name: type
 *         required: true
 *         schema:
 *           type: string
 *           enum: [T01, T05, T60]
 *         description: 資料類型，分別為 1 分鐘、5 分鐘及整點資料
 *         example: "T05"
 *       - in: query
 *         name: modelTypes
 *         style: form
 *         explode: true
 *         schema:
 *           type: array
 *           items:
 *             type: string
 *         description: 測項名稱，可重複傳入。省略時回傳所有可用測項，Count 欄位限 ERP 角色。
 *         example: ["PM2.5", "PM2.5 Count"]
 *       - in: query
 *         name: flagOnly
 *         schema:
 *           type: boolean
 *           default: false
 *         description: 是否附加所選測項的 Flag 欄位
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   description: 依資料時間升冪排列，查無資料時回傳空陣列。
 *                   items:
 *                     type: object
 *                     properties:
 *                       Date_Time:
 *                         type: string
 *                         format: date-time
 *                         nullable: true
 *                     additionalProperties: true
 *                   example:
 *                     - Date_Time: "2026-11-23T00:00:00.000Z"
 *                       "PM₂.₅": "12.5"
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       403:
 *         description: 沒有查詢該測站資料的權限
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/analytics/:PJID/:STID/table', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { startDateTime, endDateTime, timeType, modelTypes, flagOnly } = req.query ?? {};
  const selectedModelTypes = modelTypes === undefined ? [] : [modelTypes].flat();

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (
    ![PJID, STID, startDateTime, endDateTime, timeType, ...selectedModelTypes].every(
      (value) => typeof value === 'string' && value.trim()
    ) ||
    !['T01', 'T05', 'T60'].includes(timeType.trim()) ||
    (flagOnly !== undefined &&
      (typeof flagOnly !== 'string' || !['true', 'false'].includes(flagOnly.trim())))
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedTimeType = timeType.trim();
  const isFlagOnly = typeof flagOnly === 'string' && flagOnly.trim() === 'true';

  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  try {
    const result = await getStationChartData({
      PJID: trimmedPjid,
      STID: trimmedStid,
      ID: userId,
      role: userRole,
      type: trimmedTimeType,
      startDateTime: formattedStart,
      endDateTime: formattedEnd,
    });

    if (!result) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const { models, rows } = result;
    const modelNames = new Set(
      selectedModelTypes.map((name) =>
        formatChemicalFormula(name, 'subscript')
      )
    );
    const selectedModels = models.filter(
      ({ name }) => modelNames.size === 0 || modelNames.has(name)
    );

    const table = formatTableReportData(rows, selectedModels, isFlagOnly);

    return res.status(200).json({
      success: true,
      data: table,
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


// 測站月報表
/**
 * @swagger
 * /aiot/analytics/{PJID}/{STID}/monthly-report:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢自有測站月報
 *     description: 查詢有權限的測站指定期間內的每日平均值，缺少日期或測項值以 null 補齊。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: '108023'
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: '1'
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢開始時間
 *         example: '2026-11-01 00:00:00'
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間
 *         example: '2026-11-30 23:59:59'
 *       - in: query
 *         name: modelTypes
 *         required: false
 *         style: form
 *         explode: true
 *         schema:
 *           type: array
 *           items:
 *             type: string
 *         description: 測項名稱，可重複傳入 modelTypes，省略時查詢所有可用測項。Count 欄位僅供 ERP 帳號查詢。
 *         example: ['PM₂.₅', 'PM₁₀']
 *     responses:
 *       '200':
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       Date_Time:
 *                         type: string
 *                         format: date-time
 *                     additionalProperties:
 *                       type: string
 *                       nullable: true
 *                   example:
 *                     - Date_Time: '2026-11-01T00:00:00.000Z'
 *                       PM₂.₅: '12.3'
 *                       PM₁₀: null
 *       '400':
 *         description: 請求參數錯誤
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: 'Bad request'
 *                   enum: [Bad request, Invalid date range]
 *       '401':
 *         description: 身份驗證錯誤
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: 'Unauthorized'
 *                   enum: [Unauthorized, Token expired]
 *       '403':
 *         description: 沒有查詢該測站的權限
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: 'Forbidden'
 *       '500':
 *         description: 伺服器錯誤
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: 'Internal server error'
 */
router.get('/analytics/:PJID/:STID/monthly-report', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { startDateTime, endDateTime, modelTypes } = req.query ?? {};
  const selectedModelTypes = modelTypes === undefined ? [] : [modelTypes].flat();

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![PJID, STID, startDateTime, endDateTime, ...selectedModelTypes].every(
    (value) => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  try {
    const result = await getStationChartData({
      PJID: trimmedPjid,
      STID: trimmedStid,
      ID: userId,
      role: userRole,
      type: 'T60',
      startDateTime: formattedStart,
      endDateTime: formattedEnd,
    });

    if (!result) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const { models, rows } = result;
        const modelNames = new Set(
      selectedModelTypes.map((name) =>
        formatChemicalFormula(name, 'subscript')
      )
    );
    const selectedModels = models.filter(
      ({ name }) => modelNames.size === 0 || modelNames.has(name)
    );

    if (!selectedModels.length) {
      return res.status(400).json({
        success: false,
        message: 'Bad request',
      });
    }

    const data = formatMonthlyReportData(
      rows, 
      selectedModels, 
      formattedStart, 
      formattedEnd
    );

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


router.post('/open-data/dashboard/realtime', verifyToken, async (req, res) => {
  const { STID } = req.body;

  if (!STID) {
    return res.status(400).json({
      success: false,
      message: 'STID 為必填欄位。',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');


    const intervalMs = 60 * 60 * 1000;
    const endDateTime = new Date();
    endDateTime.setMinutes(0, 0, 0);
    endDateTime.setTime(endDateTime.getTime() - intervalMs);

    const startDateTime = new Date(endDateTime.getTime() - intervalMs * 4);

    const toLocalISO = (date) =>
      new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, -1);

    const startStr = toLocalISO(startDateTime);
    const endStr = toLocalISO(endDateTime);
    const query = ` 
      SELECT *
      FROM [OPENDATA].[dbo].[dTAQMNT60]
      WHERE STID = @STID
        AND Date_Time BETWEEN @startDateTime AND @endDateTime
      ORDER BY Date_Time DESC
    `;

    const rowResult = await aiotDb.request()
      .input('STID', sql.VarChar, STID)
      .input('startDateTime', sql.VarChar, startStr)
      .input('endDateTime', sql.VarChar, endStr)
      .query(query);

    const modelKeys = new Set(EPA_MODELS.map(({ value }) => value));
    const realtime = rowResult.recordset.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          modelKeys.has(key) ? formatTruncateDecimal(value, 1, false) : value,
        ])
      )
    );

    return res.status(200).json({
      success: true,
      data: {
        models: EPA_MODELS,
        realtime,
        realtimeType: 'T60',
        isEPA: true
      },
    });

  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error);

    res.status(500).json({
      success: false,
      message: '伺服器錯誤',
      error: error.message,
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/line:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢 EPA 測站歷史折線圖資料
 *     description: 查詢指定 EPA 空氣品質測站在時間區間內的逐時監測資料。回傳各測項的折線圖及原始歷史資料。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         description: 測站編號
 *         schema:
 *           type: string
 *         example: "EPA01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         schema:
 *           type: string
 *         example: "2026-11-01 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         schema:
 *           type: string
 *         example: "2026-11-01 23:00"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             description: 測項資料欄位名稱
 *                             example: "SO2"
 *                           name:
 *                             type: string
 *                             description: 測項名稱
 *                             example: "二氧化硫"
 *                           label:
 *                             type: string
 *                             description: 測項名稱及單位
 *                             example: "二氧化硫 SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             description: 測項單位
 *                             example: "ppm"
 *                     line:
 *                       type: object
 *                       description: 以測項欄位為鍵，每個資料點依序為 Unix 毫秒時間戳記與無條件捨去至小數一位的測值
 *                       additionalProperties:
 *                         type: array
 *                         items:
 *                           type: array
 *                           minItems: 2
 *                           maxItems: 2
 *                           items:
 *                             type: number
 *                             nullable: true
 *                       example:
 *                         SO2:
 *                           - [1793462400000, 12.3]
 *                           - [1793466000000, 12.5]
 *                         NO:
 *                           - [1793462400000, 8.1]
 *                           - [1793466000000, 8.3]
 *                     history:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           Date_Time:
 *                             type: string
 *                             description: 資料時間
 *                             example: "2026-11-01T00:00:00.000Z"
 *                         additionalProperties: true
 *                       example:
 *                         - Date_Time: "2026-11-01T00:00:00.000Z"
 *                           SO2: 12.345
 *                           NO: 8.123
 *                         - Date_Time: "2026-11-01T01:00:00.000Z"
 *                           SO2: 12.567
 *                           NO: 8.345
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/epa/analytics/:STID/line', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![STID, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedStid = STID.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  };

  try {
    const aiotDb = await getConnection('AIOT');
      const models = EPA_MODELS;

      const query = `
        SELECT * FROM [OPENDATA].[dbo].[dTAQMNT60]
        WHERE STID = @STID AND Date_Time BETWEEN @startDateTime AND @endDateTime
        ORDER BY Date_Time ASC
      `
      const result = await aiotDb.request()
        .input('STID', sql.VarChar, trimmedStid)
        .input('startDateTime', sql.VarChar, formattedStart)
        .input('endDateTime', sql.VarChar, formattedEnd)
        .query(query);

      const { line, rows: history } = formatLineChartData(
        result.recordset,
        models,
        1
      );

      return res.status(200).json({
        success: true,
        data: { models, line, history },
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/boxplot:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢 EPA 測站歷史盒鬚圖資料
 *     description: 查詢指定 EPA 空氣品質測站在時間區間內的逐時監測資料。依時間分組與指定百分位數計算五數摘要及離群值。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "EPA01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:00"
 *       - in: query
 *         name: timeGroup
 *         required: true
 *         schema:
 *           type: string
 *           enum: [hour, day, week, month]
 *         description: 時間分組方式
 *         example: "day"
 *       - in: query
 *         name: lower
 *         required: true
 *         schema:
 *           type: number
 *           minimum: 0
 *           maximum: 50
 *           exclusiveMaximum: true
 *         description: 下百分位數
 *         example: 25
 *       - in: query
 *         name: upper
 *         required: true
 *         schema:
 *           type: number
 *           minimum: 50
 *           exclusiveMinimum: true
 *           maximum: 100
 *         description: 上百分位數
 *         example: 75
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "SO2"
 *                           name:
 *                             type: string
 *                             example: "二氧化硫"
 *                           label:
 *                             type: string
 *                             example: "二氧化硫 SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             example: "ppm"
 *                     boxplots:
 *                       type: object
 *                       description: 各測項的盒鬚圖資料
 *                       additionalProperties:
 *                         type: object
 *                         properties:
 *                           categories:
 *                             type: array
 *                             description: 時間分組標籤
 *                             items:
 *                               type: string
 *                           data:
 *                             type: array
 *                             description: 各組盒鬚圖數值，依序為非離群最小值、下百分位數、中位數、上百分位數、非離群最大值
 *                             items:
 *                               type: array
 *                               minItems: 5
 *                               maxItems: 5
 *                               items:
 *                                 type: number
 *                           outliers:
 *                             type: array
 *                             description: 離群值資料，格式為 [分組索引, 數值]
 *                             items:
 *                               type: array
 *                               minItems: 2
 *                               maxItems: 2
 *                               items:
 *                                 type: number
 *                       example:
 *                         SO2:
 *                           categories:
 *                             - "2026-11-23"
 *                           data:
 *                             - [10.2, 12.3, 15.5, 18.7, 21.4]
 *                           outliers:
 *                             - [0, 30.5]
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/epa/analytics/:STID/boxplot', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime, timeGroup, lower, upper } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![STID, startDateTime, endDateTime, timeGroup, lower, upper].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedStid = STID.trim();
  const trimmedTimeGroup = timeGroup.trim();
  const trimmedLower = lower.trim();
  const trimmedUpper = upper.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  };

  const boxplotOptions = parseBoxplotChartOptions({
    timeGroup: trimmedTimeGroup,
    lower: trimmedLower,
    upper: trimmedUpper,
  });

  if (!boxplotOptions) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  try {
    const aiotDb = await getConnection('AIOT');
      const models = EPA_MODELS;

      const query = `
        SELECT * FROM [OPENDATA].[dbo].[dTAQMNT60]
        WHERE STID = @STID AND Date_Time BETWEEN @startDateTime AND @endDateTime
        ORDER BY Date_Time ASC
      `
      const result = await aiotDb.request()
        .input('STID', sql.VarChar, trimmedStid)
        .input('startDateTime', sql.VarChar, formattedStart)
        .input('endDateTime', sql.VarChar, formattedEnd)
        .query(query);

      const { boxplots } = formatBoxplotChartData(
        result.recordset,
        models,
        boxplotOptions
      );

      return res.status(200).json({
        success: true,
        data: { models, boxplots },
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/heatmap:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢 EPA 測站歷史熱力圖資料
 *     description: 查詢指定 EPA 空氣品質測站在時間區間內的逐時監測資料。依日期與小時彙整各測項的平均值。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "EPA01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:00"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "SO2"
 *                           name:
 *                             type: string
 *                             example: "二氧化硫"
 *                           label:
 *                             type: string
 *                             example: "二氧化硫 SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             example: "ppm"
 *                     heatmaps:
 *                       type: object
 *                       description: 各測項的熱點圖資料
 *                       additionalProperties:
 *                         type: object
 *                         properties:
 *                           days:
 *                             type: array
 *                             description: 日期清單，依日期升冪排序
 *                             items:
 *                               type: string
 *                           data:
 *                             type: array
 *                             description: 熱點圖資料，格式為 [日期索引, 小時, 平均值]
 *                             items:
 *                               type: array
 *                               minItems: 3
 *                               maxItems: 3
 *                               items:
 *                                 type: number
 *                       example:
 *                         SO2:
 *                           days:
 *                             - "2026-11-23"
 *                             - "2026-11-24"
 *                           data:
 *                             - [0, 0, 12.3]
 *                             - [0, 1, 13.5]
 *                             - [1, 0, 11.2]
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/epa/analytics/:STID/heatmap', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![STID, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedStid = STID.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  };

  try {
    const aiotDb = await getConnection('AIOT');
      const models = EPA_MODELS;

      const query = `
        SELECT * FROM [OPENDATA].[dbo].[dTAQMNT60]
        WHERE STID = @STID AND Date_Time BETWEEN @startDateTime AND @endDateTime
        ORDER BY Date_Time ASC
      `
      const result = await aiotDb.request()
        .input('STID', sql.VarChar, trimmedStid)
        .input('startDateTime', sql.VarChar, formattedStart)
        .input('endDateTime', sql.VarChar, formattedEnd)
        .query(query);
      
      const heatmaps = formatHeatmapChartData(
        result.recordset, 
        models
      );

      return res.status(200).json({ 
        success: true, 
        data: { models, heatmaps } 
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/wind-rose:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢 EPA 測站歷史風瑰圖資料
 *     description: 查詢指定 EPA 空氣品質測站在時間區間內的逐時監測資料。回傳八方位平均風速及十六方位的風速級距分布。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "EPA01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:00"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "SO2"
 *                           name:
 *                             type: string
 *                             example: "二氧化硫"
 *                           label:
 *                             type: string
 *                             example: "二氧化硫 SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             example: "ppm"
 *                     wind:
 *                       type: object
 *                       nullable: true
 *                       description: 風瑰圖資料，無對應風向或風速測項時為 null
 *                       properties:
 *                         rose:
 *                           type: array
 *                           description: 八個風向的平均風速
 *                           minItems: 8
 *                           maxItems: 8
 *                           items:
 *                             type: number
 *                           example: [1.2, 1.5, 2.1, 1.8, 0.9, 1.3, 2.4, 1.7]
 *                         distribution:
 *                           type: array
 *                           description: 各風速級距在十六個風向的資料筆數
 *                           items:
 *                             type: object
 *                             properties:
 *                               name:
 *                                 type: string
 *                                 description: 風速級距名稱
 *                                 example: "0.5–1 m/s"
 *                               data:
 *                                 type: array
 *                                 description: 十六個風向的資料筆數
 *                                 minItems: 16
 *                                 maxItems: 16
 *                                 items:
 *                                   type: integer
 *                                 example: [2, 3, 5, 1, 0, 4, 2, 1, 3, 0, 1, 2, 4, 1, 0, 2]
 *                         total:
 *                           type: integer
 *                           description: 有效風向風速資料總筆數
 *                           example: 120
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/epa/analytics/:STID/wind-rose', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![STID, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedStid = STID.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');
      const models = EPA_MODELS;
      const query = `
        SELECT * FROM [OPENDATA].[dbo].[dTAQMNT60]
        WHERE STID = @STID AND Date_Time BETWEEN @startDateTime AND @endDateTime
        ORDER BY Date_Time ASC
      `
      const result = await aiotDb.request()
        .input('STID', sql.VarChar, trimmedStid)
        .input('startDateTime', sql.VarChar, formattedStart)
        .input('endDateTime', sql.VarChar, formattedEnd)
        .query(query);

      const wind = formatWindRoseChartData(
        result.recordset, 
        models
      );

      return res.status(200).json({
        success: true,
        data: { models, wind },
      });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/wind-vector:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢 EPA 測站歷史風向風速向量圖資料
 *     description: 查詢指定 EPA 空氣品質測站在時間區間內的逐時監測資料。依時間回傳風速及風向角度。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "EPA01"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 15:00"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     models:
 *                       type: array
 *                       description: 測站測項清單
 *                       items:
 *                         type: object
 *                         properties:
 *                           value:
 *                             type: string
 *                             example: "SO2"
 *                           name:
 *                             type: string
 *                             example: "二氧化硫"
 *                           label:
 *                             type: string
 *                             example: "二氧化硫 SO₂ (ppm)"
 *                           unit:
 *                             type: string
 *                             example: "ppm"
 *                     wind:
 *                       type: object
 *                       nullable: true
 *                       description: 風向風速向量圖資料，無對應風向或風速測項時為 null
 *                       properties:
 *                         points:
 *                           type: array
 *                           description: 依時間升冪排序的風向風速資料
 *                           items:
 *                             type: array
 *                             description: 格式為 [Unix 毫秒時間戳記, 風速, 風向角度]
 *                             minItems: 3
 *                             maxItems: 3
 *                             items:
 *                               type: number
 *                           example:
 *                             - [1795382400000, 1.5, 90.0]
 *                             - [1795386000000, 2.3, 135.0]
 *                             - [1795389600000, 1.8, 180.0]
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/epa/analytics/:STID/wind-vector', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![STID, startDateTime, endDateTime].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedStid = STID.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  };

  try {
    const aiotDb = await getConnection('AIOT');
    const models = EPA_MODELS;
    const query = `
      SELECT * FROM [OPENDATA].[dbo].[dTAQMNT60]
      WHERE STID = @STID AND Date_Time BETWEEN @startDateTime AND @endDateTime
      ORDER BY Date_Time ASC
    `
    const result = await aiotDb.request()
      .input('STID', sql.VarChar, trimmedStid)
      .input('startDateTime', sql.VarChar, formattedStart)
      .input('endDateTime', sql.VarChar, formattedEnd)
      .query(query);

    const wind = formatWindVectorChartData(
      result.recordset, 
      models
    );

    return res.status(200).json({
      success: true,
      data: { models, wind },
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/daily-report:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢 EPA 測站監測日報
 *     description: 根據指定的 EPA 測站、測項及時間區間，查詢整點監測日報。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "1"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 23:59"
 *       - in: query
 *         name: modelType
 *         required: true
 *         schema:
 *           type: string
 *         description: 測項名稱或代碼
 *         example: "PM25"
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   description: 依 UTC 日期升冪排列的日報。查無歷史資料時回傳空陣列。
 *                   items:
 *                     type: object
 *                     description: 每筆包含 Date_Time 與 00:00～23:00 共 24 個小時欄位。未填入數值的小時為 null。
 *                     properties:
 *                       Date_Time:
 *                         type: string
 *                         format: date-time
 *                         description: 當天第一筆讀取到的資料時間（UTC）
 *                         example: "2026-11-23T00:00:00.000Z"
 *                     additionalProperties:
 *                       type: string
 *                       nullable: true
 *                       description: 小時欄位的測項值，數值以無條件捨去至小數第一位的字串表示。
 *                   example:
 *                     - Date_Time: "2026-11-23T00:00:00.000Z"
 *                       "00:00": "12.5"
 *                       "01:00": "13.2"
 *                       "02:00": null
 *                       "03:00": null
 *                       "04:00": null
 *                       "05:00": null
 *                       "06:00": null
 *                       "07:00": null
 *                       "08:00": null
 *                       "09:00": null
 *                       "10:00": null
 *                       "11:00": null
 *                       "12:00": null
 *                       "13:00": null
 *                       "14:00": null
 *                       "15:00": null
 *                       "16:00": null
 *                       "17:00": null
 *                       "18:00": null
 *                       "19:00": null
 *                       "20:00": null
 *                       "21:00": null
 *                       "22:00": null
 *                       "23:00": null
 *       400:
 *         description: 請求參數錯誤 || 開始時間不得晚於結束時間
 *       401:
 *         description: 身份驗證錯誤
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/epa/analytics/:STID/daily-report', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime, modelType } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![STID, startDateTime, endDateTime, modelType].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedStid = STID.trim();
  const modelKey = modelType.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  const model = EPA_MODELS.find(({ name }) => name === modelKey);

  if (!model || !/^[a-zA-Z0-9_]+$/.test(model.value)) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (!model) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  try {
    const aiotDb = await getConnection('AIOT');
    const query = `
      SELECT [Date_Time], [${model.value}]
      FROM [OPENDATA].[dbo].[dTAQMNT60]
      WHERE [STID] = @STID AND [Date_Time] BETWEEN @startDateTime AND @endDateTime
      ORDER BY [Date_Time] ASC
    `;

    const result = await aiotDb.request()
      .input('STID', sql.VarChar, trimmedStid)
      .input('startDateTime', sql.VarChar, formattedStart)
      .input('endDateTime', sql.VarChar, formattedEnd)
      .query(query);

    const report = formatDailyReportData(result.recordset, model.value);

    return res.status(200).json({
      success: true,
      data: report,
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/table:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢環境部測站歷史資料表
 *     description: 依測站及時間區間查詢整點歷史紀錄，回傳所選測項。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "1"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，格式 yyyy-MM-dd HH:mm
 *         example: "2026-11-23 23:59"
 *       - in: query
 *         name: modelTypes
 *         style: form
 *         explode: true
 *         schema:
 *           type: array
 *           items:
 *             type: string
 *         description: 測項代碼或名稱，可重複傳入。省略時回傳所有測項。
 *         example: [PM25, PM10]
 *     responses:
 *       200:
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, data]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   description: 依時間升冪排列，查無紀錄時回傳空陣列。
 *                   items:
 *                     type: object
 *                     properties:
 *                       Date_Time:
 *                         type: string
 *                         format: date-time
 *                     additionalProperties:
 *                       type: string
 *                       nullable: true
 *                   example:
 *                     - Date_Time: "2026-11-23T00:00:00.000Z"
 *                       PM25: "12.5"
 *       400:
 *         description: 請求參數錯誤
 *       401:
 *         description: 身份驗證錯誤
 *       500:
 *         description: 伺服器錯誤
 */
router.get('/epa/analytics/:STID/table', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime, modelTypes } = req.query ?? {};
  const selectedModelTypes = modelTypes === undefined ? [] : [modelTypes].flat();

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  }

  if (![STID, startDateTime, endDateTime, ...selectedModelTypes].every(
    value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  const trimmedStid = STID.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  const requestedModels = new Set(selectedModelTypes.map(value => value.trim()));
  const models = EPA_MODELS.filter(({ value, name, label }) =>
    !requestedModels.size ||
    requestedModels.has(value) ||
    requestedModels.has(name) ||
    requestedModels.has(label)
  );

  if (!models.length) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');
    const query = `
      SELECT *
      FROM [OPENDATA].[dbo].[dTAQMNT60]
      WHERE [STID] = @STID
        AND [Date_Time] BETWEEN @startDateTime AND @endDateTime
    `;

    const result = await aiotDb.request()
      .input('STID', sql.VarChar, trimmedStid)
      .input('startDateTime', sql.VarChar, formattedStart)
      .input('endDateTime', sql.VarChar, formattedEnd)
      .query(query);

    const tableModels = models.map(({ value }) => ({ name: value, value }));
    const data = formatTableReportData(result.recordset, tableModels);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});


/**
 * @swagger
 * /aiot/epa/analytics/{STID}/monthly-report:
 *   get:
 *     tags:
 *       - Chart
 *     summary: 查詢公開測站月報
 *     description: 查詢環境部測站指定期間內的每日平均值，無資料的日期仍會回傳，各測項值為 null。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: '1'
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢開始時間
 *         example: '2026-11-01 00:00:00'
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間
 *         example: '2026-11-30 23:59:59'
 *       - in: query
 *         name: modelTypes
 *         required: false
 *         style: form
 *         explode: true
 *         schema:
 *           type: array
 *           items:
 *             type: string
 *         description: 測項代碼、名稱或標籤，可重複傳入 modelTypes，省略時查詢所有測項。
 *         example: [PM25, PM10]
 *     responses:
 *       '200':
 *         description: 查詢成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       Date_Time:
 *                         type: string
 *                         format: date-time
 *                     additionalProperties:
 *                       type: string
 *                       nullable: true
 *                   example:
 *                     - Date_Time: '2026-11-01T00:00:00.000Z'
 *                       PM25: '12.3'
 *                       PM10: null
 *       '400':
 *         description: 請求參數錯誤
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: 'Bad request'
 *                   enum: [Bad request, Invalid date range]
 *       '401':
 *         description: 身份驗證錯誤
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: 'Unauthorized'
 *                   enum: [Unauthorized, Token expired]
 *       '500':
 *         description: 伺服器錯誤
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message]
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: 'Internal server error'
 */
router.get('/epa/analytics/:STID/monthly-report', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { STID } = req.params ?? {};
  const { startDateTime, endDateTime, modelTypes } = req.query ?? {};
  const selectedModelTypes = modelTypes === undefined ? [] : [modelTypes].flat();

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (![STID, startDateTime, endDateTime,...selectedModelTypes].every(
      value => typeof value === 'string' && value.trim()
  )) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  const trimmedStid = STID.trim();
  const formattedStart = formatDate(startDateTime.trim(), 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime.trim(), 'yyyy-MM-dd HH:mm', false);

  if (!formattedStart || !formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  if (formattedStart > formattedEnd) {
    return res.status(400).json({
      success: false,
      message: 'Invalid date range',
    });
  }

  const requestedModels = new Set(selectedModelTypes.map(value => value.trim()));
  const models = EPA_MODELS.filter(({ value, name, label }) =>
    !requestedModels.size ||
    requestedModels.has(value) ||
    requestedModels.has(name) ||
    requestedModels.has(label)
  );

  if (!models.length) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  try {
    const aiotDb = await getConnection('AIOT');
    const columns = models.map(({ value }) => value);
    const selectedColumns = columns.map(column => `[${column}]`).join(', ');
    const query = `
      SELECT [Date_Time], ${selectedColumns}
      FROM [OPENDATA].[dbo].[dTAQMNT60]
      WHERE [STID] = @STID
        AND [Date_Time] BETWEEN @startDateTime AND @endDateTime
    `;

    const result = await aiotDb.request()
      .input('STID', sql.VarChar, trimmedStid)
      .input('startDateTime', sql.VarChar, formattedStart)
      .input('endDateTime', sql.VarChar, formattedEnd)
      .query(query);

    const data = formatMonthlyReportData(
      result.recordset,
      columns.map(value => ({ value, name: value })),
      formattedStart,
      formattedEnd
    );

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});

module.exports = router;
