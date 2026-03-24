const http = require('http');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const { config } = require('./config');
const { ensureSchema, seedAdminIfNotExists } = require('./utils/db');

const { userSerialsRouter } = require('./routes/userSerials');
const { adminAuthRouter } = require('./routes/adminAuth');
const { adminSerialsRouter } = require('./routes/adminSerials');
const { employeeAuthRouter } = require('./routes/employeeAuth');
const { filesRouter } = require('./routes/files');
const { groupAwardsRouter } = require('./routes/groupAwards');
const { personalAwardsRouter } = require('./routes/personalAwards');
const { adminEmployeesRouter } = require('./routes/adminEmployees');
const { adminPersonalAwardsListRouter } = require('./routes/adminPersonalAwardsList');
const { meetingTypesRouter } = require('./routes/meetingTypes');
const { meetingsRouter, MEETING_WORD_EXPORT_BUILD_ID } = require('./routes/meetings');
if (!MEETING_WORD_EXPORT_BUILD_ID) {
  // eslint-disable-next-line no-console
  console.error('FATAL: meetings.js must export MEETING_WORD_EXPORT_BUILD_ID — check disk file saved.');
  process.exit(1);
}

function normalizeHealthPath(req) {
  let p = String(req.originalUrl || req.url || '').split('?')[0];
  try {
    p = decodeURIComponent(p);
  } catch (_) {
    /* ignore */
  }
  while (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }
  return p;
}

/** 仅用 Node 原生 req.url，不经过 Express（彻底规避路由层问题） */
function normalizeRawPath(url) {
  let p = String(url || '').split('?')[0];
  try {
    p = decodeURIComponent(p);
  } catch (_) {
    /* ignore */
  }
  while (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }
  return p;
}

function tryAnswerHealthAtHttpLayer(req, res) {
  const method = String(req.method || '').toUpperCase();
  const p = normalizeRawPath(req.url);
  const jsonPaths = ['/health', '/api/health-v2', '/health-v2.json'];

  if ((method === 'GET' || method === 'HEAD') && jsonPaths.includes(p)) {
    if (method === 'HEAD') {
      res.writeHead(200, { 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    const payload = {
      ok: true,
      meetingWordExportBuild: MEETING_WORD_EXPORT_BUILD_ID,
      cwd: process.cwd(),
      pid: process.pid,
      apiMarker: 'demo-backend-meeting-word-v2-2026-03',
      servedBy: 'node-http-raw',
    };
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    });
    res.end(JSON.stringify(payload, null, 2));
    return true;
  }

  if (method === 'GET' && p === '/api/server-build.txt') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(`${MEETING_WORD_EXPORT_BUILD_ID}\npid=${process.pid}\ncwd=${process.cwd()}\n`);
    return true;
  }

  return false;
}

// 启动后请看这一行路径是否为你正在改的 demo\backend\src\server.js
// eslint-disable-next-line no-console
console.log('[backend] 正在使用的 server.js 路径:', require('path').resolve(__filename));

async function main() {
  // 初始化：如果 admins 表里没有 admin，就用默认 123456 写入一条 bcrypt 哈希
  await ensureSchema();
  await seedAdminIfNotExists();

  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
      exposedHeaders: ['X-Meeting-Export-Version'],
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(morgan('dev'));

  // 避免零基础用户在浏览器直接打开 http://localhost:3001 只看到 {"error":"NOT_FOUND"}
  app.get('/', (req, res) => {
    res.type('html').send(`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"/><title>后端已运行</title></head>
<body style="font-family:sans-serif;max-width:640px;margin:2rem auto;line-height:1.6">
<h1>奖项系统后端已启动</h1>
<p>这是 <strong>API 接口服务</strong>，不是网站页面。你平时<strong>不要</strong>用这个地址当“打开网站”。</p>
<p><strong>请用前端地址打开网页</strong>（开发时一般是）：<a href="http://localhost:5173">http://localhost:5173</a></p>
<p>健康检查（新）：<a href="/api/health-v2">/api/health-v2</a> 或 <a href="/health-v2.json">/health-v2.json</a>（应含 apiMarker）</p>
<p>健康检查（旧路径）：<a href="/health">/health</a></p>
</body></html>`);
  });

  app.use(userSerialsRouter);
  app.use(employeeAuthRouter);
  app.use(filesRouter);
  app.use(adminAuthRouter);
  // 全员个人奖项列表：单独挂在 /api/admin 下，避免与其它 Router 栈顺序导致 404
  app.use('/api/admin', adminPersonalAwardsListRouter);
  app.use(groupAwardsRouter);
  app.use(personalAwardsRouter);
  app.use(adminEmployeesRouter);
  app.use(adminSerialsRouter);
  app.use(meetingTypesRouter);
  app.use(meetingsRouter);

  app.use((req, res) => {
    const body = {
      error: 'NOT_FOUND',
      /** 若浏览器里看不到下面三行，说明 3001 上不是本仓库当前这份后端 */
      demo404Tag: 'rk-demo-backend-404-v3',
      serverPid: process.pid,
      pathSeen: normalizeHealthPath(req),
      methodSeen: String(req.method || ''),
    };
    res.type('application/json; charset=utf-8');
    res.status(404).send(JSON.stringify(body, null, 2));
  });

  const server = http.createServer((req, res) => {
    if (tryAnswerHealthAtHttpLayer(req, res)) return;
    app(req, res);
  });

  server.listen(config.port, () => {
    // eslint-disable-next-line no-console
    console.log(`Health (HTTP 最外层，不经 Express): /health /api/health-v2 /health-v2.json /api/server-build.txt`);
    // eslint-disable-next-line no-console
    console.log(`Backend listening on http://localhost:${config.port}`);
    // eslint-disable-next-line no-console
    console.log(`Also open: http://127.0.0.1:${config.port}/health (avoid IPv6 ghost process)`);
    // eslint-disable-next-line no-console
    console.log(`Plain build check: http://127.0.0.1:${config.port}/api/server-build.txt`);
    // eslint-disable-next-line no-console
    console.log(`Meeting Word export build: ${MEETING_WORD_EXPORT_BUILD_ID}`);
  });

  // 简单优雅退出
  process.on('SIGINT', () => server.close(() => process.exit(0)));
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});

