const express = require('express');
const router = express.Router();
const sql = require('mssql');
const { getConnection } = require('../db/pool');
const { verifyToken } = require('../middleware/authMiddleware');
const { formatDate } = require('../utils/commonUtils');


/**
 * @swagger
 * /aiot/fire/projects:
 *   get:
 *     tags:
 *       - Fire
 *     summary: 取得使用者可查看的火災專案列表
 *     description: 根據登入使用者的身分，比對其專案權限，回傳對應的火災專案事件代碼列表。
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
 *                       ENID:
 *                         type: string
 *                         description: 事件代碼
 *                         example: "EN20240001"
 *                       PJName_TW:
 *                         type: string
 *                         description: 專案/事件中文描述
 *                         example: "火災警訊-高雄市"
 *       '401':
 *         description: 身份驗證錯誤
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/fire/projects', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  try {
    const [aiotDb, webAiotDb] = await Promise.all([
      getConnection('AIOT'),
      getConnection('WebAIOT'),
    ]);

    const userProjectsQuery = `
      SELECT [PROJID]
      FROM [WebAIOT].[dbo].[cfg_CtrlUserPJID]
      WHERE [ID] = @ID AND [ENABLE] = 1;
    `;

    const userProjectsResult = await webAiotDb
      .request()
      .input('ID', sql.VarChar(50), userId)
      .query(userProjectsQuery);

    const visibleProjList = Array.from(
      new Set(
        userProjectsResult.recordset
          .map(({ PROJID }) => String(PROJID ?? '').trim())
          .filter(Boolean)
      )
    );

    if (visibleProjList.length === 0) {
      return res.status(200).json({
        success: true,
        data: [],
      });
    }

    const aiotRequest = aiotDb.request();
    const placeholders = visibleProjList.map((projId, index) => {
      const paramName = `proj${index}`;
      aiotRequest.input(paramName, sql.VarChar(50), projId);
      return `@${paramName}`;
    });

    const eventsQuery = `
      SELECT A.[ENID], A.[Desc]
      FROM [AIOT].[dbo].[cfgEventN] AS A
      CROSS APPLY STRING_SPLIT(A.[ProjID], ',') AS B
      WHERE A.[Event] = 'EN119'
        AND A.[actENID] = 1
        AND TRIM(B.[value]) IN (${placeholders.join(', ')});
    `;
    
    const eventsResult = await aiotRequest.query(eventsQuery);
    const eventMap = new Map();

    for (const { ENID, Desc } of eventsResult.recordset) {
      if (ENID == null || eventMap.has(ENID)) {
        continue;
      }

      const projectName = typeof Desc === 'string' ? Desc.trim() : '';
      eventMap.set(ENID, {
        ENID,
        PJName_TW: projectName,
      });
    }

    return res.status(200).json({
      success: true,
      data: Array.from(eventMap.values()),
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
 * /aiot/fire/{ENID}/reports:
 *   get:
 *     tags:
 *       - Fire
 *     summary: 查詢指定事件的火災紀錄
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ENID
 *         required: true
 *         schema:
 *           type: string
 *         description: 事件代碼
 *         example: "EN20240001"
 *       - in: query
 *         name: startDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 起始時間 (格式 yyyy-MM-dd HH:mm)
 *         example: "2026-11-01 00:00"
 *       - in: query
 *         name: endDateTime
 *         required: true
 *         schema:
 *           type: string
 *         description: 結束時間 (格式 yyyy-MM-dd HH:mm)
 *         example: "2026-11-11 23:59"
 *       - in: query
 *         name: squadCount
 *         required: false
 *         schema:
 *           type: integer
 *         description: 出動分隊數下限（選填），未傳入時不篩選分隊數
 *         example: 3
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
 *                       SN:
 *                         type: string
 *                       ENID:
 *                         type: string
 *                       cDate:
 *                         type: string
 *                       Ack:
 *                         type: number
 *                       Event:
 *                         type: string
 *                       WGS84:
 *                         type: string
 *                       district:
 *                         type: string
 *                       detail:
 *                         type: string
 *                       status:
 *                         type: string
 *                       squadCount:
 *                         type: number
 *                       updateTime:
 *                         type: string
 *                       durationMinute:
 *                         type: string
 *       '400':
 *         description: 請求參數錯誤 || 開始時間不得晚於結束時間
 *       '401':
 *         description: 身份驗證錯誤
 *       '403':
 *         description: 沒有操作或存取該資源的權限
 *       '500':
 *         description: 伺服器錯誤
 */
router.get('/fire/:ENID/reports', verifyToken, async (req, res) => {
  const userId = String(req.user?.ID ?? '').trim();
  const eventId = String(req.params?.ENID ?? '').trim();
  const { startDateTime, endDateTime, squadCount } = req.query;

  const formattedStart = formatDate(startDateTime, 'yyyy-MM-dd HH:mm', false);
  const formattedEnd = formatDate(endDateTime, 'yyyy-MM-dd HH:mm', false);

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  };

  if (!eventId || !formattedStart || !formattedEnd) {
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

  const hasSquadCount =
    squadCount !== undefined &&
    squadCount !== null &&
    String(squadCount).trim() !== '';

  let parsedSquadCount = null;
  if (hasSquadCount) {
    const squadStr = String(squadCount).trim();
    if (!/^\d+$/.test(squadStr)) {
      return res.status(400).json({
        success: false,
        message: 'Bad request',
      });
    }
    parsedSquadCount = Number(squadStr);
  }

  try {
    const [aiotDb, webAiotDb] = await Promise.all([
      getConnection('AIOT'),
      getConnection('WebAIOT'),
    ]);

    const userProjectsQuery = `
      SELECT [PROJID]
      FROM [WebAIOT].[dbo].[cfg_CtrlUserPJID]
      WHERE [ID] = @ID
        AND [ENABLE] = 1;
    `;

    const eventProjectsQuery = `
      SELECT DISTINCT
        LTRIM(RTRIM(S.[value])) AS ProjID
      FROM [AIOT].[dbo].[cfgEventN] AS C
      CROSS APPLY STRING_SPLIT(C.[ProjID], ',') AS S
      WHERE C.[ENID] = @ENID
        AND C.[Event] = 'EN119'
        AND C.[actENID] = 1;
    `;

    const [userProjects, eventProjects] = await Promise.all([
      webAiotDb
        .request()
        .input('ID', sql.VarChar, userId)
        .query(userProjectsQuery),

      aiotDb
        .request()
        .input('ENID', sql.VarChar, eventId)
        .query(eventProjectsQuery),
    ]);

    const visibleProjSet = new Set(
      userProjects.recordset
        .filter((row) => row.PROJID != null)
        .map((row) => String(row.PROJID).trim())
    );

    const hasPermission = eventProjects.recordset.some(
      (row) => visibleProjSet.has(String(row.ProjID ?? '').trim())
    );

    if (!hasPermission) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const squadFilterClause = hasSquadCount
      ? 'AND parsed.squadCount >= @SquadCount'
      : '';

    const query = `
      SELECT
          L.[SN],
          L.[ENID],
          CONVERT(VARCHAR(19), L.[cDate], 126) AS cDate,
          L.[Ack],
          C.[Event],
          CASE
            WHEN P.secondPipe > 0
            THEN REPLACE(
              LEFT(L.[conST], P.secondPipe - 1),
              '|',
              ','
            )
            ELSE NULL
          END AS WGS84,
          parsed.district,
          parsed.detail,
          parsed.status,
          parsed.squadCount,
          CONVERT(
            VARCHAR(19),
            TRY_CONVERT(DATETIME, parsed.updateTime),
            126
          ) AS updateTime,
          CASE
            WHEN TRY_CONVERT(DATETIME, parsed.updateTime) IS NOT NULL
            THEN
              CAST(
                DATEDIFF(
                  MINUTE,
                  L.[cDate],
                  TRY_CONVERT(DATETIME, parsed.updateTime)
                ) / 60 AS VARCHAR(20)
              ) + '小時' +
              RIGHT(
                '0' + CAST(
                  DATEDIFF(
                    MINUTE,
                    L.[cDate],
                    TRY_CONVERT(DATETIME, parsed.updateTime)
                  ) % 60 AS VARCHAR(2)
                ),
                2
              ) + '分鐘'
            ELSE NULL
          END AS durationMinute

      FROM [AIOT].[dbo].[logEventN] AS L

      JOIN [AIOT].[dbo].[cfgEventN] AS C
        ON L.[ENID] = C.[ENID]

      CROSS APPLY (
        SELECT
          CHARINDEX(
            '|',
            L.[conST],
            CHARINDEX('|', L.[conST]) + 1
          ) AS secondPipe
      ) AS P

      CROSS APPLY (
        SELECT
          CHARINDEX('【案件地點】', L.[conText]) AS districtPos,
          CHARINDEX('【案件詳細】', L.[conText]) AS detailPos,
          CHARINDEX('【執行狀況】', L.[conText]) AS statusPos,
          CHARINDEX('【出動分隊數】', L.[conText]) AS squadPos,
          CHARINDEX('【更新時間】', L.[conText]) AS updatePos
      ) AS pos

      CROSS APPLY (
        SELECT
          district =
            CASE
              WHEN pos.districtPos > 0
              THEN REPLACE(
                REPLACE(
                  SUBSTRING(
                    L.[conText],
                    pos.districtPos + 6,
                    CHARINDEX(
                      '|',
                      L.[conText] + '|',
                      pos.districtPos + 6
                    ) - (pos.districtPos + 6)
                  ),
                  '【', ''
                ),
                '[', ''
              )
              ELSE NULL
            END,

          detail =
            CASE
              WHEN pos.detailPos > 0
              THEN SUBSTRING(
                L.[conText],
                pos.detailPos + 6,
                CHARINDEX(
                  '|',
                  L.[conText] + '|',
                  pos.detailPos + 6
                ) - (pos.detailPos + 6)
              )
              ELSE NULL
            END,

          status =
            CASE
              WHEN pos.statusPos > 0
              THEN SUBSTRING(
                L.[conText],
                pos.statusPos + 6,
                CHARINDEX(
                  '|',
                  L.[conText] + '|',
                  pos.statusPos + 6
                ) - (pos.statusPos + 6)
              )
              ELSE NULL
            END,

          squadCount =
            CASE
              WHEN pos.squadPos > 0
              THEN TRY_CONVERT(
                INT,
                ISNULL(
                  NULLIF(
                    SUBSTRING(
                      L.[conText],
                      pos.squadPos + 7,
                      CHARINDEX(
                        '|',
                        L.[conText] + '|',
                        pos.squadPos + 7
                      ) - (pos.squadPos + 7)
                    ),
                    ''
                  ),
                  '0'
                )
              )
              ELSE NULL
            END,

          updateTime =
            CASE
              WHEN pos.updatePos > 0
              THEN SUBSTRING(
                L.[conText],
                pos.updatePos + 6,
                19
              )
              ELSE NULL
            END
      ) AS parsed

      WHERE L.[cDate] BETWEEN
        CONVERT(DATETIME2(0), @startDateTime, 120)
        AND CONVERT(DATETIME2(0), @endDateTime, 120)

        AND L.[ENID] = @ENID
        ${squadFilterClause};
    `;

    const request = aiotDb
      .request()
      .input('startDateTime', sql.VarChar, formattedStart)
      .input('endDateTime', sql.VarChar, formattedEnd)
      .input('ENID', sql.VarChar, eventId);

    if (hasSquadCount) {
      request.input('SquadCount', sql.Int, parsedSquadCount);
    }

    const result = await request.query(query);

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

module.exports = router;
