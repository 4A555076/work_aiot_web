const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const sql = require('mssql');
const { getConnection } = require('../db/pool');
const { verifyToken } = require('../middleware/authMiddleware');
const { fileEnsureDirectory, fileRemoveAll, fileRenamePathKeys } = require('../utils/fileUtils');
const { idGenerateDateSequence, idGenerateMonthlySequence } = require('../utils/idUtils');
const { uploadCreateImageMiddleware, uploadRunMiddleware } = require('../utils/uploadUtils');
const { TIMETYPE_MINUTES_MAP } = require('../constants');
const {
  formatChemicalFormula,
  formatTruncateDecimal,
  formatDate 
} = require('../utils/commonUtils');

const INSPECTION_IMAGE_BASE_PATH = '\\\\192.168.3.204\\JSEnE_new\\JS99_暫存區\\_datAIOT\\_inspection_Image';
const INSPECTION_IMAGE_DIRECTIONS = ['East', 'South', 'North', 'West'];

function createInspectionImageSignature(userID, bookID, fileName) {
  return crypto
    .createHmac('sha256', process.env.JWT_TOKEN)
    .update(`${userID}\0${bookID}\0${fileName}`)
    .digest('hex');
}

function inspectionImageSignatureIsValid(signature, userID, bookID, fileName) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;

  const expected = createInspectionImageSignature(userID, bookID, fileName);
  return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'));
}


/**
 * @swagger
 * /aiot/projects:
 *   get:
 *     tags: [station]
 *     summary: 查詢專案清單
 *     description: 回傳登入者有權限且啟用中的專案，依專案編號降冪排序。
 *     security:
 *       - bearerAuth: []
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
 *                       PJID:
 *                         type: string
 *                         description: 事件代碼
 *                         example: "107038"
 *                       PJName_TW:
 *                         type: string
 *                         description: 專案中文描述
 *                         example: "小型專案"
 *       '401':
 *         description: 身份驗證錯誤
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/projects', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      SELECT
        a.[PJID],
        a.[PJName_TW]
      FROM [AIOT].[dbo].[ctrlProject] a
      WHERE a.[actPJID] = 1
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] b
          WHERE b.[ID] = @ID
            AND b.[ENABLE] = 1
            AND b.[PROJID] = a.[PJID]
        )
      ORDER BY a.[PJID] DESC;
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .query(query);

    return res.status(200).json({
      success: true,
      data: result.recordset,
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
 * /aiot/user/stations:
 *   get:
 *     tags: [station]
 *     summary: 查詢使用者可存取的測站
 *     description: 回傳登入使用者有權限查詢的測站。所有查詢條件皆為選填，提供多個條件時會同時套用。查無符合條件的測站時回傳空陣列。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: PJID
 *         required: false
 *         schema:
 *           type: string
 *         description: 專案編號，完全比對。
 *         example: "107038"
 *       - in: query
 *         name: STID
 *         required: false
 *         schema:
 *           type: string
 *         description: 測站編號，完全比對。
 *         example: "O30218"
 *       - in: query
 *         name: keyword
 *         required: false
 *         schema:
 *           type: string
 *         description: 測站編號或測站名稱的關鍵字。
 *         example: "O30218"
 *       - in: query
 *         name: enabled
 *         required: false
 *         schema:
 *           type: string
 *           enum: ["0", "1"]
 *         description: 測站啟用狀態，0 為停用，1 為啟用，省略時查詢所有狀態。
 *         example: "1"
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
 *                       ProjID:
 *                         type: string
 *                         example: "107038"
 *                         description: 專案編號
 *                       PJName_TW:
 *                         type: string
 *                         description: 專案中文名稱
 *                       STID:
 *                         type: string
 *                         example: "O30218"
 *                         description: 測站編號
 *                       IIT:
 *                         type: string
 *                         description: 測站名稱
 *                       Desc:
 *                         type: string
 *                         description: 測站描述
 *                       geoLat:
 *                         type: number
 *                         description: 緯度
 *                       geoLng:
 *                         type: number
 *                         description: 經度
 *       '400':
 *         description: 請求參數錯誤
 *       '401':
 *         description: 身份驗證錯誤
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/user/stations', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { PJID, STID, keyword, enabled } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (
    ![PJID, STID].every(
      (value) => value === undefined ||
        (typeof value === 'string' && value.trim())
    ) ||
    (keyword !== undefined && typeof keyword !== 'string') ||
    (enabled !== undefined &&
      (typeof enabled !== 'string' || !['0', '1'].includes(enabled.trim())))
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID?.trim();
  const trimmedStid = STID?.trim();
  const trimmedKeyword = keyword?.trim() || null;

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      SELECT
        a.[ProjID],
        b.[PJName_TW],
        a.[STID],
        a.[IIT],
        a.[Desc],
        a.[geoLat],
        a.[geoLng]
      FROM [AIOT].[dbo].[ctrlStation] a
      INNER JOIN [AIOT].[dbo].[ctrlProject] b
        ON a.[ProjID] = b.[PJID]
      WHERE (@PJID IS NULL OR a.[ProjID] = @PJID)
        AND (@STID IS NULL OR a.[STID] = @STID)
        AND (@enabled IS NULL OR a.[Enabled] = @enabled)
        AND (
          @keyword IS NULL
          OR a.[STID] LIKE '%' + @keyword + '%'
          OR a.[IIT] LIKE '%' + @keyword + '%'
        )
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[ProjID]
            AND (
              u.[ALL] = '1'
              OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
              OR a.[STID] IN (
                SELECT [value]
                FROM STRING_SPLIT(u.[IN_STID], ',')
              )
            )
        );
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .input('STID', sql.VarChar, trimmedStid)
      .input('keyword', sql.VarChar, trimmedKeyword)
      .input('enabled', sql.Int, enabled)
      .query(query);

    return res.status(200).json({
      success: true,
      data: result.recordset,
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
 * /aiot/projects/{PJID}/stations:
 *   get:
 *     tags: [station]
 *     summary: 查詢專案測站清單
 *     description: 回傳使用者可查詢的專案測站，可依啟用狀態篩選。查無符合條件的測站時回傳空陣列。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "107038"
 *       - in: query
 *         name: enabled
 *         required: false
 *         schema:
 *           type: string
 *           enum: ["0", "1"]
 *         description: 測站啟用狀態，0 為停用，1 為啟用，省略時查詢所有狀態。
 *         example: "1"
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
 *                       ProjID:
 *                         type: string
 *                         example: "107038"
 *                         description: 專案編號
 *                       PJName_TW:
 *                         type: string
 *                         description: 專案中文名稱
 *                       STID:
 *                         type: string
 *                         example: "O30218"
 *                         description: 測站編號
 *                       IIT:
 *                         type: string
 *                         description: 測站名稱
 *                       Desc:
 *                         type: string
 *                         description: 測站描述
 *                       geoLat:
 *                         type: number
 *                         description: 緯度
 *                       geoLng:
 *                         type: number
 *                         description: 經度
 *       '400':
 *         description: 請求參數錯誤
 *       '401':
 *         description: 身份驗證錯誤
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/projects/:PJID/stations', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { PJID } = req.params ?? {};
  const { enabled } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (
    ![PJID].every(
      (value) => typeof value === 'string' && value.trim()
    ) ||
    (enabled !== undefined &&
      (typeof enabled !== 'string' || !['0', '1'].includes(enabled.trim())))
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  const trimmedPjid = PJID.trim();

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      SELECT
        a.[ProjID],
        b.[PJName_TW],
        a.[STID],
        a.[IIT],
        a.[Desc],
        a.[geoLat],
        a.[geoLng]
      FROM [AIOT].[dbo].[ctrlStation] a
      INNER JOIN [AIOT].[dbo].[ctrlProject] b
        ON a.[ProjID] = b.[PJID]
      WHERE a.[ProjID] = @PJID
        AND (@enabled IS NULL OR a.[Enabled] = @enabled)
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[ProjID]
            AND (
              u.[ALL] = '1'
              OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
              OR a.[STID] IN (
                SELECT [value]
                FROM STRING_SPLIT(u.[IN_STID], ',')
              )
            )
        );
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .input('enabled', sql.Int, enabled)
      .query(query);

    return res.status(200).json({
      success: true,
      data: result.recordset,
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
 * /aiot/projects/{PJID}/stations/{STID}/models:
 *   get:
 *     tags: [station]
 *     summary: 查詢測站測項設定
 *     description: 回傳指定測站的測項名稱及單位。ERP 帳號的測項名稱及單位會套用化學式下標格式，並額外回傳各測項的筆數顯示名稱。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "107038"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "O30218"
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
 *                       ProjID:
 *                         type: string
 *                         example: "107038"
 *                         description: 專案編號
 *                       STID:
 *                         type: string
 *                         example: "O30218"
 *                         description: 測站編號
 *                       IIT:
 *                         type: string
 *                         description: 測站名稱
 *                       ParName1:
 *                         type: string
 *                         nullable: true
 *                         description: 第 1 個測項名稱
 *                       ParName2:
 *                         type: string
 *                         nullable: true
 *                         description: 第 2 個測項名稱
 *                       ParName3:
 *                         type: string
 *                         nullable: true
 *                         description: 第 3 個測項名稱
 *                       ParName4:
 *                         type: string
 *                         nullable: true
 *                         description: 第 4 個測項名稱
 *                       ParName5:
 *                         type: string
 *                         nullable: true
 *                         description: 第 5 個測項名稱
 *                       ParName6:
 *                         type: string
 *                         nullable: true
 *                         description: 第 6 個測項名稱
 *                       ParName7:
 *                         type: string
 *                         nullable: true
 *                         description: 第 7 個測項名稱
 *                       ParName8:
 *                         type: string
 *                         nullable: true
 *                         description: 第 8 個測項名稱
 *                       ParUnit1:
 *                         type: string
 *                         nullable: true
 *                         description: 第 1 個測項單位
 *                       ParUnit2:
 *                         type: string
 *                         nullable: true
 *                         description: 第 2 個測項單位
 *                       ParUnit3:
 *                         type: string
 *                         nullable: true
 *                         description: 第 3 個測項單位
 *                       ParUnit4:
 *                         type: string
 *                         nullable: true
 *                         description: 第 4 個測項單位
 *                       ParUnit5:
 *                         type: string
 *                         nullable: true
 *                         description: 第 5 個測項單位
 *                       ParUnit6:
 *                         type: string
 *                         nullable: true
 *                         description: 第 6 個測項單位
 *                       ParUnit7:
 *                         type: string
 *                         nullable: true
 *                         description: 第 7 個測項單位
 *                       ParUnit8:
 *                         type: string
 *                         nullable: true
 *                         description: 第 8 個測項單位
 *                       ParName1Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 1 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *                       ParName2Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 2 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *                       ParName3Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 3 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *                       ParName4Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 4 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *                       ParName5Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 5 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *                       ParName6Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 6 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *                       ParName7Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 7 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *                       ParName8Count:
 *                         type: string
 *                         nullable: true
 *                         description: 第 8 個測項的筆數顯示名稱，僅 ERP 帳號回傳
 *       '400':
 *         description: 請求參數錯誤
 *       '401':
 *         description: 身份驗證錯誤
 *       '403':
 *         description: 查無可存取的測站測項設定
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/projects/:PJID/stations/:STID/models', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (
    ![PJID, STID].every(
      (value) => typeof value === 'string' && value.trim()
    )
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      SELECT
        a.[ProjID],
        a.[STID],
        a.[IIT],
        b.[ParName1],
        b.[ParName2],
        b.[ParName3],
        b.[ParName4],
        b.[ParName5],
        b.[ParName6],
        b.[ParName7],
        b.[ParName8],
        b.[ParUnit1],
        b.[ParUnit2],
        b.[ParUnit3],
        b.[ParUnit4],
        b.[ParUnit5],
        b.[ParUnit6],
        b.[ParUnit7],
        b.[ParUnit8]
      FROM [AIOT].[dbo].[ctrlStation] a
      INNER JOIN [AIOT].[dbo].[cfgModel] b
        ON a.[Model] = b.[Model]
      WHERE a.[ProjID] = @PJID
        AND a.[STID] = @STID
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[ProjID]
            AND (
              u.[ALL] = '1'
              OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
              OR a.[STID] IN (
                SELECT [value]
                FROM STRING_SPLIT(u.[IN_STID], ',')
              )
            )
        );
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .input('STID', sql.VarChar, trimmedStid)
      .query(query);

    if (!result.recordset.length) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const models = result.recordset.map((record) => {
      if (userRole !== 'ERP') return record;

      const updatedRecord = { ...record };

      Object.entries(record).forEach(([key, value]) => {
        if (key.startsWith('ParName')) {
          updatedRecord[key] = formatChemicalFormula(value, 'subscript');
          updatedRecord[`${key}Count`] = value
            ? `${updatedRecord[key]} (Count)`
            : null;
        } else if (key.startsWith('ParUnit')) {
          updatedRecord[key] = formatChemicalFormula(value, 'subscript');
        }
      });

      return updatedRecord;
    });

    return res.status(200).json({
      success: true,
      data: models,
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
 * /aiot/projects/{PJID}/stations/{STID}/data:
 *   get:
 *     tags: [station]
 *     summary: 查詢測站監測資料
 *     description: 查詢指定測站在起訖時間內的監測資料。AIOT 帳號的回應會移除 Count 欄位。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "107038"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "O30001"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢起始時間，後端以分鐘為查詢精度。
 *         example: "2026-12-08 00:00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 查詢結束時間，須大於或等於起始時間。
 *         example: "2026-12-09 09:00"
 *       - in: query
 *         name: type
 *         required: false
 *         schema:
 *           type: string
 *           enum: [T01, T05, T60]
 *         description: 資料時間類型，分別為 1 分鐘、5 分鐘及 60 分鐘。
 *         example: T01
 *       - in: query
 *         name: top
 *         required: false
 *         schema:
 *           type: string
 *         description: 查詢模式，對應預存程序的 APP 參數。
 *         example: TOP
 *       - in: query
 *         name: SELECT_COUNT
 *         required: false
 *         schema:
 *           type: string
 *           pattern: '^[0-9]+$'
 *         description: 筆數查詢選項，使用由數字組成的非負整數字串，對應預存程序的 SELECT_COUNT 參數。
 *         example: "10"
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
 *                       ProjID:
 *                         type: string
 *                       STID:
 *                         type: string
 *                       STName:
 *                         type: string
 *                       Value1:
 *                         type: number
 *                       Count1:
 *                         type: number
 *                       Status1:
 *                         type: string
 *                       Value2:
 *                         type: number
 *                       Count2:
 *                         type: number
 *                       Status2:
 *                         type: string
 *                       Value3:
 *                         type: number
 *                       Count3:
 *                         type: number
 *                       Status3:
 *                         type: string
 *                       Value4:
 *                         type: number
 *                       Count4:
 *                         type: number
 *                       Status4:
 *                         type: string
 *                       Value5:
 *                         type: number
 *                       Count5:
 *                         type: number
 *                       Status5:
 *                         type: string
 *                       Value6:
 *                         type: number
 *                       Count6:
 *                         type: number
 *                       Status6:
 *                         type: string
 *                       Value7:
 *                         type: number
 *                       Count7:
 *                         type: number
 *                       Status7:
 *                         type: string
 *                       Value8:
 *                         type: number
 *                       Count8:
 *                         type: number
 *                       Status8:
 *                         type: string
 *                       sValue:
 *                         type: number
 *       '400':
 *         description: 請求參數錯誤或起始時間晚於結束時間
 *       '401':
 *         description: 身份驗證錯誤
 *       '403':
 *         description: 查無可存取的指定測站
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/projects/:PJID/stations/:STID/data', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const userRole = String(req.user?.role ?? '').trim();
  const { PJID, STID } = req.params ?? {};
  const { startDateTime, endDateTime, type, top, SELECT_COUNT } = req.query ?? {};

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (
    ![PJID, STID, startDateTime, endDateTime].every(
      (value) => typeof value === 'string' && value.trim()
    ) ||
    (type !== undefined &&
      (typeof type !== 'string' || !Object.hasOwn(TIMETYPE_MINUTES_MAP, type.trim()))) ||
    (top !== undefined &&
      (typeof top !== 'string' || !top.trim())) ||
    (SELECT_COUNT !== undefined &&
      (typeof SELECT_COUNT !== 'string' || !/^\d+$/.test(SELECT_COUNT.trim())))
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();
  const trimmedTimeType = type?.trim();
  const trimmedTop = top?.trim();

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

    const query = `
      SELECT
        a.[STID]
      FROM [AIOT].[dbo].[ctrlStation] a
      WHERE a.[ProjID] = @PJID
        AND a.[STID] = @STID
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[ProjID]
            AND (
              u.[ALL] = '1'
              OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
              OR a.[STID] IN (
                SELECT [value]
                FROM STRING_SPLIT(u.[IN_STID], ',')
              )
            )
        );
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .input('STID', sql.VarChar, trimmedStid)
      .query(query);

    if (!result.recordset.length) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    let query2 = `
      EXEC [dbo].[GetData]
        @STID = @STID,
        @PROJID = @PJID,
        @FDATE = @startDateTime,
        @TDATE = @endDateTime
    `;

    if (trimmedTimeType) query2 += ', @TYPE = @type';
    if (trimmedTop) query2 += ', @APP = @top';
    if (SELECT_COUNT !== undefined) query2 += ', @SELECT_COUNT = @SELECT_COUNT';

    const result2 = await aiotDb
      .request()
      .input('STID', sql.VarChar, trimmedStid)
      .input('PJID', sql.VarChar, trimmedPjid)
      .input('startDateTime', sql.VarChar, formattedStart)
      .input('endDateTime', sql.VarChar, formattedEnd)
      .input('type', sql.VarChar, trimmedTimeType)
      .input('top', sql.VarChar, trimmedTop)
      .input('SELECT_COUNT', sql.Int, SELECT_COUNT)
      .query(query2);

    const decimalPlaces = trimmedPjid === '200209' ? 2 : 1;

    const rows = result2.recordset.map((record) =>
      Object.fromEntries(
        Object.entries(record)
          .filter(([key]) => !(userRole === 'AIOT' && key.startsWith('Count')))
          .map(([key, value]) => {
            if (
              (key.startsWith('Value') || key.startsWith('Count')) &&
              typeof value === 'number'
            ) {
              return [key, formatTruncateDecimal(value, decimalPlaces, false)];
            }

            return [key, value];
          })
      )
    );

    // 排除目前時間的第一筆資料
    const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
    now.setSeconds(0, 0);

    if (
      !trimmedTop &&
      rows.length > 0 &&
      new Date(rows[0].Date_Time).setSeconds(0, 0) === now.getTime()
    ) {
      rows.shift();
    };

    return res.status(200).json({
      success: true,
      data: rows,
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
 * /aiot/projects/{PJID}/stations/{STID}:
 *   get:
 *     tags: [station]
 *     summary: 查詢測站詳細資料
 *     description: 回傳指定測站的基本資料、位置及設備資訊。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "107038"
 *       - in: path
 *         name: STID
 *         required: true
 *         schema:
 *           type: string
 *         description: 測站編號
 *         example: "O30218"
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
 *                       ProjID:
 *                         type: string
 *                         example: "107038"
 *                         description: 專案編號
 *                       PJName_TW:
 *                         type: string
 *                         description: 專案中文名稱
 *                       STID:
 *                         type: string
 *                         example: "O30218"
 *                         description: 測站編號
 *                       IIT:
 *                         type: string
 *                         description: 測站名稱
 *                       Desc:
 *                         type: string
 *                         description: 測站描述
 *                       geoLat:
 *                         type: number
 *                         description: 緯度
 *                       geoLng:
 *                         type: number
 *                         description: 經度
 *                       County:
 *                         type: string
 *                         description: 縣市
 *                       Town:
 *                         type: string
 *                         description: 鄉鎮市區
 *                       AreaType:
 *                         type: string
 *                         description: 區域類型
 *                       Area:
 *                         type: string
 *                         description: 區域
 *                       Alt:
 *                         type: number
 *                         description: 海拔高度
 *                       BinVer:
 *                         type: string
 *                         description: 韌體版本
 *                       StuFreq:
 *                         description: 取樣頻率
 *                       KinUpDateTime:
 *                         type: string
 *                         format: date-time
 *                         nullable: true
 *                         description: 設備更新時間
 *                       DeviceID:
 *                         type: string
 *                         description: 設備編號
 *       '400':
 *         description: 請求參數錯誤
 *       '401':
 *         description: 身份驗證錯誤
 *       '403':
 *         description: 查無可存取的指定測站
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/projects/:PJID/stations/:STID', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { PJID, STID } = req.params ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (
    ![PJID, STID].every(
      (value) => typeof value === 'string' && value.trim()
    )
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();
  const trimmedStid = STID.trim();

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      SELECT
        a.[ProjID],
        b.[PJName_TW],
        a.[STID],
        a.[IIT],
        a.[geoLat],
        a.[geoLng],
        a.[County],
        a.[Town],
        a.[AreaType],
        a.[Area],
        a.[Desc],
        a.[Alt],
        a.[BinVer],
        a.[StuFreq],
        a.[KinUpDateTime],
        a.[DeviceID]
      FROM [AIOT].[dbo].[ctrlStation] a
      INNER JOIN [AIOT].[dbo].[ctrlProject] b
        ON a.[ProjID] = b.[PJID]
      WHERE a.[ProjID] = @PJID
        AND a.[STID] = @STID
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[ProjID]
            AND (
              u.[ALL] = '1'
              OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
              OR a.[STID] IN (
                SELECT [value]
                FROM STRING_SPLIT(u.[IN_STID], ',')
              )
            )
        );
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .input('STID', sql.VarChar, trimmedStid)
      .query(query);

    if (!result.recordset.length) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    return res.status(200).json({
      success: true,
      data: result.recordset,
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
 * /aiot/projects/{PJID}/missing-hours:
 *   get:
 *     tags: [station]
 *     summary: 查詢專案測站缺值統計
 *     description: 回傳有權限且已啟用的測站中，最近一個已結束小時的缺值計數為空值，或與前一小時的差值超過專案門檻的測站及其每小時計數。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "107038"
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
 *                         description: 統計日期，格式為 yyyy-MM-ddTHH:mm:ss
 *                       ProjID:
 *                         type: string
 *                         example: "107038"
 *                         description: 專案編號
 *                       STID:
 *                         type: string
 *                         example: "O30218"
 *                         description: 測站編號
 *                       IIT:
 *                         type: string
 *                         description: 測站名稱
 *                       Desc:
 *                         type: string
 *                         description: 測站描述
 *                       criteriaTDR:
 *                         type: integer
 *                         description: 缺值判定門檻
 *                       Prev_dCnt23:
 *                         type: integer
 *                         nullable: true
 *                         description: 前一日 23 時的缺值計數
 *                       dCnt00:
 *                         type: integer
 *                         nullable: true
 *                         description: 00 時的缺值計數
 *                       dCnt01:
 *                         type: integer
 *                         nullable: true
 *                         description: 01 時的缺值計數
 *                       dCnt02:
 *                         type: integer
 *                         nullable: true
 *                         description: 02 時的缺值計數
 *                       dCnt03:
 *                         type: integer
 *                         nullable: true
 *                         description: 03 時的缺值計數
 *                       dCnt04:
 *                         type: integer
 *                         nullable: true
 *                         description: 04 時的缺值計數
 *                       dCnt05:
 *                         type: integer
 *                         nullable: true
 *                         description: 05 時的缺值計數
 *                       dCnt06:
 *                         type: integer
 *                         nullable: true
 *                         description: 06 時的缺值計數
 *                       dCnt07:
 *                         type: integer
 *                         nullable: true
 *                         description: 07 時的缺值計數
 *                       dCnt08:
 *                         type: integer
 *                         nullable: true
 *                         description: 08 時的缺值計數
 *                       dCnt09:
 *                         type: integer
 *                         nullable: true
 *                         description: 09 時的缺值計數
 *                       dCnt10:
 *                         type: integer
 *                         nullable: true
 *                         description: 10 時的缺值計數
 *                       dCnt11:
 *                         type: integer
 *                         nullable: true
 *                         description: 11 時的缺值計數
 *                       dCnt12:
 *                         type: integer
 *                         nullable: true
 *                         description: 12 時的缺值計數
 *                       dCnt13:
 *                         type: integer
 *                         nullable: true
 *                         description: 13 時的缺值計數
 *                       dCnt14:
 *                         type: integer
 *                         nullable: true
 *                         description: 14 時的缺值計數
 *                       dCnt15:
 *                         type: integer
 *                         nullable: true
 *                         description: 15 時的缺值計數
 *                       dCnt16:
 *                         type: integer
 *                         nullable: true
 *                         description: 16 時的缺值計數
 *                       dCnt17:
 *                         type: integer
 *                         nullable: true
 *                         description: 17 時的缺值計數
 *                       dCnt18:
 *                         type: integer
 *                         nullable: true
 *                         description: 18 時的缺值計數
 *                       dCnt19:
 *                         type: integer
 *                         nullable: true
 *                         description: 19 時的缺值計數
 *                       dCnt20:
 *                         type: integer
 *                         nullable: true
 *                         description: 20 時的缺值計數
 *                       dCnt21:
 *                         type: integer
 *                         nullable: true
 *                         description: 21 時的缺值計數
 *                       dCnt22:
 *                         type: integer
 *                         nullable: true
 *                         description: 22 時的缺值計數
 *                       dCnt23:
 *                         type: integer
 *                         nullable: true
 *                         description: 23 時的缺值計數
 *       '400':
 *         description: 請求參數錯誤
 *       '401':
 *         description: 身份驗證錯誤
 *       '403':
 *         description: 查無可存取的指定專案
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/projects/:PJID/missing-hours', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { PJID } = req.params ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (
    ![PJID].every(
      (value) => typeof value === 'string' && value.trim()
    )
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  };

  const trimmedPjid = PJID.trim();

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      SELECT
        a.[tbAIOT]
      FROM [AIOT].[dbo].[ctrlProject] a
      WHERE a.[PJID] = @PJID
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[PJID]
        );
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .query(query);


    if (!result.recordset.length) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const { tbAIOT } = result.recordset[0];

    if (!tbAIOT || !/^[A-Za-z0-9_]+$/.test(tbAIOT)) {
      console.error(`Invalid ctrlProject.tbAIOT value for PJID ${trimmedPjid}`);

      return res.status(500).json({
        success: false,
        message: 'Internal server error',
      });
    };

    const now = new Date();
    const currentHour = now.getHours();

    const todayStr = formatDate(now, 'yyyy-MM-dd', false);
    const yesterdayStr = formatDate(
      new Date(now.getTime() - 24 * 60 * 60 * 1000),
      'yyyy-MM-dd',
      false
    );

    let onlyDate, prevDate, currentColumn, prevColumn;

    if (currentHour === 0) {
      currentColumn = 'a.[dCnt23]';
      prevColumn = 'a.[dCnt22]';
      onlyDate = yesterdayStr;
      prevDate = formatDate(
        new Date(now.getTime() - 48 * 60 * 60 * 1000),
        'yyyy-MM-dd',
        false
      );
    } else if (currentHour === 1) {
      currentColumn = 'a.[dCnt00]';
      prevColumn = 'p.[Prev_dCnt23]';
      onlyDate = todayStr;
      prevDate = yesterdayStr;
    } else {
      const curH = String(currentHour - 1).padStart(2, '0');
      const preH = String(currentHour - 2).padStart(2, '0');

      currentColumn = `a.[dCnt${curH}]`;
      prevColumn = `a.[dCnt${preH}]`;
      onlyDate = todayStr;
      prevDate = yesterdayStr;
    }

    const query2 = `
      WITH PrevData AS (
        SELECT
          [ProjID],
          [STID],
          [dCnt23] AS [Prev_dCnt23]
        FROM [AIOT].[dbo].[${tbAIOT}TDR]
        WHERE [ProjID] = @PJID
          AND [Date_Time] = @prevDate
      )
      SELECT
        CONVERT(VARCHAR(19), a.[Date_Time], 126) AS [Date_Time],
        c.[ProjID],
        a.[STID],
        b.[criteriaTDR],
        c.[IIT],
        c.[Desc],
        p.[Prev_dCnt23],
        a.[dCnt00],
        a.[dCnt01],
        a.[dCnt02],
        a.[dCnt03],
        a.[dCnt04],
        a.[dCnt05],
        a.[dCnt06],
        a.[dCnt07],
        a.[dCnt08],
        a.[dCnt09],
        a.[dCnt10],
        a.[dCnt11],
        a.[dCnt12],
        a.[dCnt13],
        a.[dCnt14],
        a.[dCnt15],
        a.[dCnt16],
        a.[dCnt17],
        a.[dCnt18],
        a.[dCnt19],
        a.[dCnt20],
        a.[dCnt21],
        a.[dCnt22],
        a.[dCnt23]
      FROM [AIOT].[dbo].[${tbAIOT}TDR] a
      LEFT JOIN PrevData p
        ON a.[ProjID] = p.[ProjID]
        AND a.[STID] = p.[STID]
      INNER JOIN [AIOT].[dbo].[ctrlProject] b
        ON a.[ProjID] = b.[PJID]
      INNER JOIN [AIOT].[dbo].[ctrlStation] c
        ON a.[ProjID] = c.[ProjID]
        AND a.[STID] = c.[STID]
      WHERE a.[ProjID] = @PJID
        AND a.[Date_Time] = @onlyDate
        AND c.[Enabled] = 1
        AND (
          ${currentColumn} IS NULL
          OR (
            ISNULL(CAST(${currentColumn} AS INT), 0)
            - ISNULL(CAST(${prevColumn} AS INT), 0)
            > b.[criteriaTDR]
          )
        )
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[ProjID]
            AND (
              u.[ALL] = '1'
              OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
              OR a.[STID] IN (
                SELECT [value]
                FROM STRING_SPLIT(u.[IN_STID], ',')
              )
            )
        );
    `;

    const result2 = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .input('prevDate', sql.VarChar, prevDate)
      .input('onlyDate', sql.VarChar, onlyDate)
      .query(query2);

    return res.status(200).json({
      success: true,
      data: result2.recordset,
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
 * /aiot/projects/{PJID}/alarms:
 *   get:
 *     tags: [station]
 *     summary: 查詢專案測站警報
 *     description: 回傳使用者可查詢的測站警報，並排除 CO 測項。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: PJID
 *         required: true
 *         schema:
 *           type: string
 *         description: 專案編號
 *         example: "107038"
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
 *                     additionalProperties: true
 *                     properties:
 *                       STID:
 *                         type: string
 *                         example: "O30218"
 *                         description: 測站編號
 *                       ITEM:
 *                         type: string
 *                         description: 警報測項
 *       '400':
 *         description: 請求參數錯誤
 *       '401':
 *         description: 身份驗證錯誤
 *       '403':
 *         description: 專案內查無可存取的測站
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/projects/:PJID/alarms', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { PJID } = req.params ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  }

  if (
    ![PJID].every(
      (value) => typeof value === 'string' && value.trim()
    )
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  const trimmedPjid = PJID.trim();

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      SELECT
        a.[STID]
      FROM [AIOT].[dbo].[ctrlStation] a
      WHERE a.[ProjID] = @PJID
        AND EXISTS (
          SELECT 1
          FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
          WHERE u.[ID] = @ID
            AND u.[ENABLE] = 1
            AND u.[PROJID] = a.[ProjID]
            AND (
              u.[ALL] = '1'
              OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
              OR a.[STID] IN (
                SELECT [value]
                FROM STRING_SPLIT(u.[IN_STID], ',')
              )
            )
        );
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('PJID', sql.VarChar, trimmedPjid)
      .query(query);

    if (!result.recordset.length) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const query2 = `
      EXEC [dbo].[STP_AIOTWEB_GetStationAlarmByProjID]
        @PJID = @PJID;
    `;

    const result2 = await aiotDb
      .request()
      .input('PJID', sql.VarChar, trimmedPjid)
      .query(query2);

    const accessibleStations = new Set(
      result.recordset.map(({ STID }) => STID)
    );

    const filtered = result2.recordset.filter(
      (row) => accessibleStations.has(row.STID) && row.ITEM !== 'CO'
    );

    return res.status(200).json({
      success: true,
      data: filtered,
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
 * /aiot/stations/nearby:
 *   get:
 *     tags: [station]
 *     summary: 查詢附近測站
 *     description: 查詢登入者有權限且已啟用的測站，依距離由近到遠排序。
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: lat
 *         required: true
 *         description: 緯度
 *         schema: { type: number, minimum: -90, maximum: 90, example: 23.71 }
 *       - in: query
 *         name: lng
 *         required: true
 *         description: 經度
 *         schema: { type: number, minimum: -180, maximum: 180, example: 120.43 }
 *       - in: query
 *         name: radius
 *         description: 查詢半徑（公尺），與 nearest 至少提供一項
 *         schema: { type: number, minimum: 0, exclusiveMinimum: true, example: 500 }
 *       - in: query
 *         name: nearest
 *         description: 最近測站筆數，與 radius 至少提供一項
 *         schema: { type: integer, minimum: 1, maximum: 2147483647, example: 5 }
 *     responses:
 *       '200':
 *         description: 查詢成功，無符合條件的測站時回傳空陣列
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
 *                   items:
 *                     type: object
 *                     properties:
 *                       ProjID:
 *                         type: string
 *                       PJName_TW:
 *                         type: string
 *                       STID:
 *                         type: string
 *                       IIT:
 *                         type: string
 *                       Desc:
 *                         type: string
 *                       geoLat:
 *                         type: number
 *                       geoLng:
 *                         type: number
 *                       distance:
 *                         type: number
 *       '400':
 *         description: 請求參數錯誤
 *       '401':
 *         description: 身份驗證錯誤
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/stations/nearby', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const { lat, lng, radius, nearest } = req.query ?? {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  }

  if (
    ![lat, lng].every(
      (value) => typeof value === 'string' && value.trim()
    ) ||
    !Number.isFinite(Number(lat)) ||
    !Number.isFinite(Number(lng)) ||
    Number(lat) < -90 ||
    Number(lat) > 90 ||
    Number(lng) < -180 ||
    Number(lng) > 180 ||
    (radius !== undefined &&
      (typeof radius !== 'string' || !radius.trim() ||
        !Number.isFinite(Number(radius)) || Number(radius) <= 0)) ||
    (nearest !== undefined &&
      (typeof nearest !== 'string' || !nearest.trim() ||
        !Number.isInteger(Number(nearest)) ||
        Number(nearest) <= 0 || Number(nearest) > 2147483647)) ||
    (radius === undefined && nearest === undefined)
  ) {
    return res.status(400).json({
      success: false,
      message: 'Bad request',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
      WITH Stations AS (
        SELECT
          a.[ProjID],
          b.[PJName_TW],
          a.[STID],
          a.[IIT],
          a.[Desc],
          a.[geoLat],
          a.[geoLng],
          TRY_CONVERT(float, NULLIF(LTRIM(RTRIM(CONVERT(varchar(100), a.[geoLat], 3))), '')) AS [latitude],
          TRY_CONVERT(float, NULLIF(LTRIM(RTRIM(CONVERT(varchar(100), a.[geoLng], 3))), '')) AS [longitude]
        FROM [AIOT].[dbo].[ctrlStation] a
        INNER JOIN [AIOT].[dbo].[ctrlProject] b
          ON a.[ProjID] = b.[PJID]
        WHERE a.[Enabled] = 1
          AND EXISTS (
            SELECT 1
            FROM [192.168.3.202].[WebAIOT].[dbo].[cfg_CtrlUserPJID] u
            WHERE u.[ID] = @ID
              AND u.[ENABLE] = 1
              AND u.[PROJID] = a.[ProjID]
              AND (
                u.[ALL] = '1'
                OR a.[STID] BETWEEN u.[ST_STID] AND u.[ED_STID]
                OR a.[STID] IN (
                  SELECT [value]
                  FROM STRING_SPLIT(u.[IN_STID], ',')
                )
              )
          )
      ),
      Haversine AS (
        SELECT
          *,
          POWER(SIN(RADIANS([latitude] - @lat) / 2), 2)
          + COS(RADIANS(@lat)) * COS(RADIANS([latitude]))
          * POWER(SIN(RADIANS([longitude] - @lng) / 2), 2) AS [h]
        FROM Stations
        WHERE [latitude] BETWEEN -90 AND 90
          AND [longitude] BETWEEN -180 AND 180
      ),
      StationsWithDistance AS (
        SELECT
          *,
          CAST(ROUND(6371000.0 * 2 * ASIN(SQRT(
            CASE
              WHEN [h] > 1 THEN 1.0
              WHEN [h] < 0 THEN 0.0
              ELSE [h]
            END
          )), 0) AS int) AS [distance]
        FROM Haversine
      )
      SELECT TOP (ISNULL(@nearest, 2147483647))
        [ProjID], [PJName_TW], [STID], [IIT], [Desc], [geoLat], [geoLng], [distance]
      FROM StationsWithDistance
      WHERE @nearest IS NOT NULL OR [distance] <= @radius
      ORDER BY [distance] ASC, [ProjID] ASC, [STID] ASC;
    `;

    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, userId)
      .input('lat', sql.Float, Number(lat))
      .input('lng', sql.Float, Number(lng))
      .input('radius', sql.Float, radius === undefined ? null : Number(radius))
      .input('nearest', sql.Int, nearest === undefined ? null : Number(nearest))
      .query(query);

    return res.status(200).json({
      success: true,
      data: result.recordset,
    });
  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
});




router.post('/projects/disconnections', verifyToken, async (req, res) => {
  const { ID } = req.user;
  const { PJID, STID = null, filterStatus = 'All', filterKeywords = null } = req.body;

  if (!ID) {
    return res.status(401).json({
      success: false,
      message: 'ID is missing.',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `EXEC [STP_AIOTWEB_GetDisconnectedByProjIDOrSTID] @PJID = @PJID, @STID = @STID, @FilterStatus = @filterStatus, @FilterKeywords = @filterKeywords`;

    const result = await aiotDb
      .request()
      .input('PJID', sql.VarChar, PJID)
      .input('STID', sql.VarChar, STID)
      .input('FilterStatus', sql.VarChar, filterStatus)
      .input('FilterKeywords', sql.NVarChar, filterKeywords ? JSON.stringify(filterKeywords) : null)
      .query(query);

    res.status(200).json({
      success: true,
      data: result.recordset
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

router.post('/stations/inspections', verifyToken, async (req, res) => {
  const { ID } = req.user;
  const { PJID, startDateTime, endDateTime } = req.body;

  if (!ID) {
    return res.status(401).json({ success: false, message: 'ID is missing.' });
  }

  try {
    const [iotDb, aiotDb] = await Promise.all([getConnection('IOT'), getConnection('AIOT')]);

    const query = 'EXEC [dbo].[GetUserStations] @ID = @ID, @InputPJID = @PJID';
    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, ID)
      .input('PJID', sql.VarChar, PJID)
      .query(query);

    const validIITs = [...new Set(result.recordset.map((record) => record.IIT).filter(Boolean))];

    if (validIITs.length === 0) {
      return res.status(200).json({ success: true, data: [] });
    }

    // SQL Server 每次請求最多 2,100 個參數；超過時才退回記憶體過濾。
    const canFilterInQuery = validIITs.length <= 2000;
    const inspectionRequest = iotDb
      .request()
      .input('startDateTime', sql.Date, startDateTime)
      .input('endDateTime', sql.Date, endDateTime);

    const iitFilter = canFilterInQuery
      ? `AND A.[IIT] IN (${validIITs.map((iit, index) => {
          const parameterName = `iit${index}`;
          inspectionRequest.input(parameterName, sql.VarChar, iit);
          return `@${parameterName}`;
        }).join(', ')})`
      : '';

    const query2 = `
      SELECT 
        A.[BookID],A.[IIT],A.[InspectionID],A.[StartDate],A.[StartTime],
        B.[Environmental],B.[Outside],B.[Electricity],B.[FixedCheck],B.[LockCheck],B.[Clean],
        B.[Surrounding1M],B.[Surrounding50M],B.[ValueStable],B.[FixRecord],B.[Migrate],
        C.[East],C.[North],C.[South],C.[West]
      FROM [IOT].[dbo].[InspectionMain] A
      LEFT JOIN [IOT].[dbo].[InspectionResult] B ON A.[BookID] = B.[BookID]
      LEFT JOIN [IOT].[dbo].[InspectionImg] C ON A.[BookID] = C.[BookID]
      WHERE A.[StartDate] BETWEEN @startDateTime AND @endDateTime
      ${iitFilter}
      ORDER BY A.[StartDate] DESC, A.[StartTime] DESC
    `;

    const result2 = await inspectionRequest.query(query2);

    const validIITSet = new Set(validIITs);
    const filteredResults = canFilterInQuery
      ? result2.recordset
      : result2.recordset.filter((record) => validIITSet.has(record.IIT));
    
    const renamedResults = fileRenamePathKeys(filteredResults);

    // 相同日期的紀錄共用資料夾；網路磁碟目錄只讀一次。
    const folderFiles = new Map();
    const folderPrefixes = [...new Set(
      renamedResults
        .map((record) => record.BookID?.substring(0, 8))
        .filter(Boolean),
    )];

    await Promise.all(folderPrefixes.map(async (prefix) => {
      try {
        folderFiles.set(prefix, await fs.promises.readdir(path.join(INSPECTION_IMAGE_BASE_PATH, prefix)));
      } catch (error) {
        folderFiles.set(prefix, []);
      }
    }));

    // 查詢只回傳圖片 URL；圖片改為畫面需要時才串流，避免 Base64 撐大整包 JSON。
    const updatedResults = renamedResults.map((record) => {
      const bookIDPrefix = record.BookID ? record.BookID.substring(0, 8) : '';
      const existingFiles = folderFiles.get(bookIDPrefix) || [];

      INSPECTION_IMAGE_DIRECTIONS.forEach((direction) => {
        const storedFileName = typeof record[direction] === 'string'
          ? path.basename(record[direction].replace(/\\/g, '/'))
          : '';
        const targetPrefix = `${record.BookID}_${direction}.`.toLowerCase();
        const matchedFile = existingFiles.find((file) =>
          file.toLowerCase() === storedFileName.toLowerCase()
          || file.toLowerCase().startsWith(targetPrefix)
        );

        if (!matchedFile) {
          record[direction] = null;
          return;
        }

        const signature = createInspectionImageSignature(ID, record.BookID, matchedFile);
        record[direction] = `/stations/inspections/images/${encodeURIComponent(record.BookID)}/${encodeURIComponent(matchedFile)}?signature=${signature}`;
      });

      return record;
    });

    res.status(200).json({
      success: true,
      data: updatedResults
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

router.get(
  '/stations/inspections/images/:bookID/:fileName',
  verifyToken,
  async (req, res) => {
    const { ID } = req.user;
    const { bookID, fileName } = req.params;
    const { signature } = req.query;

    const isSafeBookID = /^[A-Za-z0-9_-]+$/.test(bookID);

    const isSafeFileName =
      path.basename(fileName) === fileName &&
      INSPECTION_IMAGE_DIRECTIONS.some((direction) =>
        fileName
          .toLowerCase()
          .startsWith(`${bookID}_${direction}.`.toLowerCase()),
      );

    const isValidSignature = inspectionImageSignatureIsValid(
      signature,
      ID,
      bookID,
      fileName,
    );

    if (!isSafeBookID || !isSafeFileName || !isValidSignature) {
      return res.status(403).json({
        success: false,
        message: '無權存取此圖片',
      });
    }

    const filePath = path.join(
      INSPECTION_IMAGE_BASE_PATH,
      bookID.substring(0, 8),
      fileName,
    );

    try {
      const fileStat = await fs.promises.stat(filePath);

      if (!fileStat.isFile()) {
        return res.status(404).json({
          success: false,
          message: '找不到圖片',
        });
      }

      res.type(path.extname(fileName));
      res.set('Cache-Control', 'private, max-age=3600');

      return fs.createReadStream(filePath).pipe(res);
    } catch (error) {
      if (error.code === 'ENOENT') {
        return res.status(404).json({
          success: false,
          message: '找不到圖片',
        });
      }

      console.error(`${req.method} ${req.originalUrl} error:`, error);

      return res.status(500).json({
        success: false,
        message: '圖片讀取失敗',
      });
    }
  },
);

router.post('/add/stations/inspections', verifyToken, async (req, res) => {
  let uploadedFiles = [];
  let transaction;

  try {
    const { ID } = req.user;

    if (!ID) {
      return res.status(401).json({
        success: false,
        message: 'ID is missing.',
      });
    }

    const iotDb = await getConnection('IOT');
    const latestBookIdResult = await iotDb.request().query(`
      SELECT TOP (1) [BookID]
      FROM [IOT].[dbo].[InspectionMain]
      ORDER BY [BookID] DESC
    `);
    const bookID = idGenerateDateSequence(latestBookIdResult.recordset[0]?.BookID);
    const uploadFolderPath = await fileEnsureDirectory(
      path.join(INSPECTION_IMAGE_BASE_PATH, bookID.substring(0, 8)),
    );
    const upload = uploadCreateImageMiddleware({
      destination: uploadFolderPath,
      fields: ['east', 'south', 'north', 'west'],
      filename: (file) => `${bookID}_${file.fieldname}${path.extname(file.originalname).toLowerCase()}`,
    });

    await uploadRunMiddleware(upload, req, res);
    uploadedFiles = Object.values(req.files || {}).flat();

    let data;
    try {
      data = JSON.parse(req.body.data || '{}');
    } catch {
      await fileRemoveAll(uploadedFiles, {
        onError: (error) => console.error('Remove inspection image failed:', error),
      });
      return res.status(400).json({
        success: false,
        message: '巡檢資料格式錯誤。',
      });
    }
    const {
      inspectionID,
      IIT,
      startDate,
      startTime,
      weather,
      TMP,
      HUM,
      modelType,
      environmental,
      outside,
      electricity,
      fixedCheck,
      lockCheck,
      clean,
      surrounding1M,
      surrounding50M,
      valueStable,
      fixRecord,
      migrate,
    } = data;

    const requiredValues = [
      IIT,
      startDate,
      startTime,
      weather,
      TMP,
      HUM,
      modelType,
      environmental,
      outside,
      electricity,
      fixedCheck,
      lockCheck,
      clean,
      surrounding1M,
      surrounding50M,
      valueStable,
      fixRecord,
      migrate,
    ];
    const requiredImages = ['east', 'south', 'north', 'west'];
    const hasEmptyValue = requiredValues.some(
      (value) => value === null || value === undefined || value === '',
    );
    const hasMissingImage = requiredImages.some((field) => !req.files?.[field]?.[0]);

    if (hasEmptyValue || hasMissingImage) {
      await fileRemoveAll(uploadedFiles, {
        onError: (error) => console.error('Remove inspection image failed:', error),
      });
      return res.status(400).json({
        success: false,
        message: '請填寫所有必填欄位並上傳四張圖片',
      });
    }

    const query = `
        INSERT INTO [IOT].[dbo].[InspectionMain]
        ([BookID], [ID], [InspectionID], [IIT], [StartDate], [StartTime], [FinisgTime], [Weather], [Temp], [HUM], [ModelType])
        VALUES (@BookID, @ID, @InspectionID, @IIT, @StartDate, @StartTime, @FinisgTime, @Weather, @Temp, @HUM, @ModelType)
      `;
    const query2 = `
        INSERT INTO [IOT].[dbo].[InspectionResult]
        ([BookID], [Environmental], [Outside], [Electricity], [FixedCheck], [LockCheck], [Clean], [Surrounding1M], [Surrounding50M], [ValueStable], [FixRecord], [Migrate])
        VALUES (@BookID, @Environmental, @Outside, @Electricity, @FixedCheck, @LockCheck, @Clean, @Surrounding1M, @Surrounding50M, @ValueStable, @FixRecord, @Migrate)
      `;

    const finishDate = new Date();
    const finisgTime = `${String(finishDate.getHours()).padStart(2, '0')}:${String(finishDate.getMinutes()).padStart(2, '0')}`;

    transaction = new sql.Transaction(iotDb);
    await transaction.begin();

    await transaction
      .request()
      .input('BookID', sql.VarChar, bookID)
      .input('ID', sql.VarChar, ID)
      .input('InspectionID', sql.VarChar, inspectionID || '')
      .input('IIT', sql.VarChar, IIT)
      .input('StartDate', sql.VarChar, startDate)
      .input('StartTime', sql.VarChar, startTime)
      .input('FinisgTime', sql.VarChar, finisgTime)
      .input('Weather', sql.Int, weather)
      .input('Temp', sql.Int, TMP)
      .input('HUM', sql.Int, HUM)
      .input('ModelType', sql.VarChar, modelType)
      .query(query);

    await transaction
      .request()
      .input('BookID', sql.VarChar, bookID)
      .input('Environmental', sql.VarChar, environmental)
      .input('Outside', sql.VarChar, outside)
      .input('Electricity', sql.VarChar, electricity)
      .input('FixedCheck', sql.VarChar, fixedCheck)
      .input('LockCheck', sql.VarChar, lockCheck)
      .input('Clean', sql.VarChar, clean)
      .input('Surrounding1M', sql.VarChar, surrounding1M)
      .input('Surrounding50M', sql.VarChar, surrounding50M)
      .input('ValueStable', sql.VarChar, valueStable)
      .input('FixRecord', sql.VarChar, fixRecord)
      .input('Migrate', sql.VarChar, migrate)
      .query(query2);

    await transaction.commit();
    transaction = null;

    res.status(200).json({
      success: true,
      data: { bookID },
      message: '資料和圖片已成功儲存'
    });

  } catch (error) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error('Rollback inspection error:', rollbackError);
      }
    }
    uploadedFiles = Object.values(req.files || {}).flat();
    await fileRemoveAll(uploadedFiles, {
      onError: (fileError) => console.error('Remove inspection image failed:', fileError),
    });
    console.error(`${req.method} ${req.originalUrl} error:`, error);

    res.status(500).json({
      success: false,
      message: '伺服器錯誤',
      error: error.message
    });
  }
});

router.post('/stations/health-reports', verifyToken, async (req, res) => {
  const { ID } = req.user;
  const { PJID, yearMonth } = req.body;

  if (!ID) {
    return res.status(401).json({
      success: false,
      message: 'ID is missing.',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `EXEC [dbo].[GetUserStations] @ID = @ID, @InputPJID = @PJID, @Enabled = @enabled`;
    const result = await aiotDb
      .request()
      .input('ID', sql.VarChar, ID)
      .input('PJID', sql.VarChar, PJID)
      .input('enabled', sql.Int, 1)
      .query(query);

    const query2 = `EXEC [dbo].[STP_AIOTWEB_GetStationCompleteness] @PJID = @PJID, @YearMonth = @yearMonth`;
    const result2 = await aiotDb
      .request()
      .input('PJID', sql.VarChar, PJID)
      .input('YearMonth', sql.VarChar, yearMonth)
      .query(query2);

    const visibleStidSet = new Set(result.recordset.map((row) => row.STID));
    const filtered = result2.recordset.filter((row) => visibleStidSet.has(row.STID));

    res.status(200).json({
      success: true,
      data: filtered
    });

  } catch (error) {
    console.error(`${req.method} ${req.originalUrl} error:`, error);

    res.status(500).json({
      success: false,
      message: '伺服器錯誤',
      error: error.message
    });
  }
});

router.post('/stations/disconnections/detail', verifyToken, async (req, res) => {
  const { PJID, STID, yearMonth, switchGap } = req.body;

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `EXEC [dbo].[STP_AIOTWEB_GetStationDisconnectDetail] @PJID = @PJID, @STID = @STID, @YearMonth = @yearMonth, @switchGap = @switchGap`;
    const result = await aiotDb
      .request()
      .input('PJID', sql.VarChar, PJID)
      .input('STID', sql.VarChar, STID)
      .input('YearMonth', sql.VarChar, yearMonth)
      .input('switchGap', sql.Int, switchGap)
      .query(query);

    res.status(200).json({
      success: true,
      data: result.recordset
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

router.post('/stations/health-reports/detail', verifyToken, async (req, res) => {
  const { startDate, endDate, PJIDList } = req.body;

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `EXEC [dbo].[STP_AIOTWEB_GetProjectHealthPercent] @StartDate = @startDate, @EndDate = @endDate, @PJIDList = @PJIDList`;
    const result = await aiotDb
      .request()
      .input('startDate', sql.VarChar, startDate)
      .input('endDate', sql.VarChar, endDate)
      .input('PJIDList', sql.VarChar, PJIDList)
      .query(query);

    res.status(200).json({
      success: true,
      data: result.recordset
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

router.post('/stations/disconnections/status', verifyToken, async (req, res) => {
  const { ID } = req.user;
  const { PJID, STID = null, filterStatus = 'All', filterKeywords = null } = req.body;

  if (!ID) {
    return res.status(401).json({
      success: false,
      message: 'ID is missing.',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
            EXEC [STP_AIOTWEB_GetDisconnectedByProjIDOrSTID] 
                @PJID = @PJID, 
                @STID = @STID,
                @FilterStatus = @filterStatus, 
                @FilterKeywords = @filterKeywords
        `;
    const result = await aiotDb
      .request()
      .input('PJID', sql.VarChar, PJID)
      .input('STID', sql.VarChar, STID)
      .input('FilterStatus', sql.VarChar, filterStatus)
      .input('FilterKeywords', sql.NVarChar, filterKeywords ? JSON.stringify(filterKeywords) : null)
      .query(query);

    res.status(200).json({
      success: true,
      data: result.recordset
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

router.post('/stations/uninstalled', verifyToken, async (req, res) => {
  const { ID } = req.user;
  const { ProjID = null, STID = null, startDateTime = null, endDateTime = null, stationStatus = 'all' } = req.body;

  if (!ID) {
    return res.status(401).json({
      success: false,
      message: 'ID is missing.',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');

    const query = `
          SELECT 
              [OLID],[DeviceID],[STID],[IIT],[Desc],[datOffLine],[noteOffLine], 
              [STAgencyEID],[datOnLine],[typeOffLine],[noteDiabled],[EID]
          FROM [AIOT].[dbo].[logSTOffLine]
          CROSS APPLY (
              SELECT DATEADD(DAY, 1, CAST(@endDateTime AS DATETIME)) AS endDateNextDay
          ) AS Boundary
          WHERE 1 = 1
              AND (@ProjID IS NULL OR [ProjID] = @ProjID)
              AND (@STID IS NULL OR [STID] = @STID)
              AND (
                  @stationStatus = 'all'

                  OR (@stationStatus = 'online' AND [datOnLine] IS NOT NULL AND [datOnLine] <> '')
                  OR (@stationStatus = 'offline' AND ([datOnLine] IS NULL OR [datOnLine] = ''))
              )
              AND (
                  @startDateTime IS NULL OR @endDateTime IS NULL
                  
                  OR (@stationStatus = 'all' AND (([datOffLine] >= @startDateTime AND [datOffLine] <= Boundary.endDateNextDay) or ([datOnLine] >= @startDateTime AND [datOnLine] <= Boundary.endDateNextDay)))
                  OR (@stationStatus = 'online' AND [datOnLine] BETWEEN @startDateTime AND Boundary.endDateNextDay)
                  OR (@stationStatus = 'offline' AND [datOffLine] BETWEEN @startDateTime AND Boundary.endDateNextDay)
              )
          ORDER BY [datOffLine] DESC;
      `;

    const result = await aiotDb
      .request()
      .input('ProjID', sql.VarChar, ProjID)
      .input('STID', sql.VarChar, STID)
      .input('startDateTime', sql.VarChar, startDateTime)
      .input('endDateTime', sql.VarChar, endDateTime)
      .input('stationStatus', sql.VarChar, stationStatus)
      .query(query);

    res.status(200).json({
      success: true,
      data: result.recordset,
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

router.post('/add/stations/uninstalled', verifyToken, async (req, res) => {
  const { ID } = req.user;
  const {
    datOffLine,
    datOnLine,
    ProjID,
    STID,
    STAgencyEID,
    EID,
    logType,
    typeOffLine,
    noteOffLine,
    noteDiabled,
  } = req.body;
  let transaction;

  if (!ID) {
    return res.status(401).json({
      success: false,
      message: 'ID is missing.',
    });
  }

  if (!ProjID || !STID || !datOffLine) {
    return res.status(400).json({
      success: false,
      message: 'ProjID、STID 與 datOffLine 為必填欄位。',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');
    transaction = new sql.Transaction(aiotDb);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

    const query = `SELECT TOP (1) [OLID] FROM [AIOT].[dbo].[logSTOffLine] WITH (UPDLOCK, HOLDLOCK) ORDER BY [OLID] DESC`;
    const query2 = `SELECT [ProjID],[STID],[IIT],[Desc],[DeviceID] FROM [AIOT].[dbo].[ctrlStation] WHERE [ProjID] = @ProjID AND [STID] = @STID`;

    const {
      recordset: [{ OLID: lastOLID } = {}],
    } = await transaction.request().query(query);
    const { recordset: stationRows } = await transaction
      .request()
      .input('ProjID', sql.VarChar, ProjID)
      .input('STID', sql.VarChar, STID)
      .query(query2);

    if (!stationRows.length) {
      await transaction.rollback();
      transaction = null;
      return res.status(404).json({
        success: false,
        message: '查無指定測站。',
      });
    }

    const { IIT, Desc, DeviceID } = stationRows[0];
    const newOLID = idGenerateMonthlySequence(lastOLID, 'OL');

    const query3 = `
          INSERT INTO [AIOT].[dbo].[logSTOffLine]
              ([OLID],[datOffLine],[datOnLine],[ProjID],[STID],[IIT],[DeviceID],[Desc],
              [STAgencyEID],[EID],[logType],[typeOffLine],[noteOffLine],[noteDiabled],[Ack])
          VALUES
              (@OLID,@datOffLine,@datOnLine,@ProjID,@STID,@IIT,@DeviceID,@Desc,
              @STAgencyEID,@EID,@logType,@typeOffLine,@noteOffLine,@noteDiabled,NULL)
        `;

    await transaction
      .request()
      .input('OLID', sql.VarChar, newOLID)
      .input('datOffLine', sql.VarChar, datOffLine)
      .input('datOnLine', sql.VarChar, datOnLine)
      .input('ProjID', sql.VarChar, ProjID)
      .input('STID', sql.VarChar, STID)
      .input('IIT', sql.VarChar, IIT)
      .input('DeviceID', sql.VarChar, DeviceID)
      .input('Desc', sql.NVarChar, Desc)
      .input('STAgencyEID', sql.VarChar, STAgencyEID)
      .input('EID', sql.VarChar, EID)
      .input('logType', sql.Int, logType)
      .input('typeOffLine', sql.NVarChar, typeOffLine)
      .input('noteOffLine', sql.NVarChar, noteOffLine)
      .input('noteDiabled', sql.VarChar, noteDiabled)
      .query(query3);

    await transaction.commit();
    transaction = null;

    res.status(200).json({
      success: true,
      message: '下架測站資料新增成功'
    });

  } catch (error) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error('Rollback uninstalled station error:', rollbackError);
      }
    }
    console.error(`${req.method} ${req.originalUrl} error:`, error);

    res.status(500).json({
      success: false,
      message: '伺服器錯誤',
      error: error.message
    });
  }
});

router.put('/edit/stations/uninstalled', verifyToken, async (req, res) => {
  const { ID } = req.user;
  const {
    OLID,
    datOnLine,
    STAgencyEID,
    EID,
    logType,
    typeOffLine,
    noteOffLine,
    noteDiabled,
  } = req.body;

  if (!ID) {
    return res.status(401).json({
      success: false,
      message: 'ID is missing.',
    });
  }

  if (!OLID) {
    return res.status(400).json({ success: false, message: 'OLID 為必填欄位。' });
  }

  try {
    const aiotDb = await getConnection('AIOT');
    const query = `
          UPDATE [AIOT].[dbo].[logSTOffLine]
          SET
              [datOnLine] = @datOnLine,
              [STAgencyEID] = @STAgencyEID,
              [EID] = @EID,
              [logType] = @logType,
              [typeOffLine] = @typeOffLine,
              [noteOffLine] = @noteOffLine,
              [noteDiabled] = @noteDiabled
          WHERE [OLID] = @OLID
        `;

    const result = await aiotDb
      .request()
      .input('OLID', sql.VarChar, OLID)
      .input('datOnLine', sql.VarChar, datOnLine)
      .input('STAgencyEID', sql.VarChar, STAgencyEID)
      .input('EID', sql.VarChar, EID)
      .input('logType', sql.Int, logType)
      .input('typeOffLine', sql.NVarChar, typeOffLine)
      .input('noteOffLine', sql.NVarChar, noteOffLine)
      .input('noteDiabled', sql.VarChar, noteDiabled)
      .query(query);

    if (!result.rowsAffected[0]) {
      return res.status(404).json({
        success: false,
        message: '查無指定的下架測站資料。',
      });
    }

    res.status(200).json({
      success: true,
      message: '下架測站資料編輯成功',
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

router.delete('/delete/stations/uninstalled', verifyToken, async (req, res) => {
  const { OLID } = req.body;

  if (!OLID) {
    return res.status(400).json({
      success: false,
      message: 'OLID 為必填欄位。',
    });
  }

  try {
    const aiotDb = await getConnection('AIOT');
    const query = `
      DELETE FROM [AIOT].[dbo].[logSTOffLine]
      WHERE [OLID] = @OLID;
    `;
    const result = await aiotDb.request().input('OLID', sql.VarChar, OLID).query(query);

    if (!result.rowsAffected[0]) {
      return res.status(404).json({
        success: false,
        message: '查無指定的下架測站資料。',
      });
    }

    res.status(200).json({
      success: true,
      message: '下架測站資料刪除成功'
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

module.exports = router;
