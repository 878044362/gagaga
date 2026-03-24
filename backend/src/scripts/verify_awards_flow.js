const fs = require('fs');
const path = require('path');

const { pool, ensureSchema } = require('../utils/db');

function jsonHeaders() {
  return { 'Content-Type': 'application/json' };
}

async function httpJson(url, { method = 'GET', token, body } = {}) {
  const res = await fetch(url, {
    method,
    headers: {
      ...(jsonHeaders()),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function httpFetchRaw(url, { token } = {}) {
  const res = await fetch(url, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.text().catch(() => '');
  return { ok: res.ok, status: res.status, data };
}

async function main() {
  await ensureSchema();

  const apiBase = 'http://localhost:3001';

  // 准备用于测试的“证书文件”（下载接口只检查文件是否存在）
  const uploadsDir = path.join(process.cwd(), 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const cert1 = 'verify_dummy.pdf';
  const cert2 = 'verify_dummy2.pdf';
  fs.writeFileSync(path.join(uploadsDir, cert1), 'dummy');
  fs.writeFileSync(path.join(uploadsDir, cert2), 'dummy2');

  // 1) 管理员登录
  const adminLogin = await httpJson(`${apiBase}/api/admin/login`, {
    method: 'POST',
    body: { username: 'admin', password: '123456' },
  });
  if (!adminLogin.ok) throw new Error(`Admin login failed: ${adminLogin.status} ${JSON.stringify(adminLogin.data)}`);
  const adminToken = adminLogin.data.token;

  // 2) 创建两名员工
  const suffix = Date.now();
  const emp1 = await httpJson(`${apiBase}/api/admin/employees`, {
    method: 'POST',
    token: adminToken,
    body: { name: `测试员工1_${suffix}`, username: `test_emp1_${suffix}`, password: '123456' },
  });
  if (!emp1.ok) throw new Error(`Create employee1 failed: ${emp1.status} ${JSON.stringify(emp1.data)}`);

  const emp2 = await httpJson(`${apiBase}/api/admin/employees`, {
    method: 'POST',
    token: adminToken,
    body: { name: `测试员工2_${suffix}`, username: `test_emp2_${suffix}`, password: '123456' },
  });
  if (!emp2.ok) throw new Error(`Create employee2 failed: ${emp2.status} ${JSON.stringify(emp2.data)}`);

  // 3) 员工登录（用于调用员工端接口）
  const emp1Login = await httpJson(`${apiBase}/api/employee/login`, {
    method: 'POST',
    body: { username: emp1.data.username, password: '123456' },
  });
  if (!emp1Login.ok) throw new Error(`Employee1 login failed: ${emp1Login.status} ${JSON.stringify(emp1Login.data)}`);
  const emp1Token = emp1Login.data.token;

  const emp2Login = await httpJson(`${apiBase}/api/employee/login`, {
    method: 'POST',
    body: { username: emp2.data.username, password: '123456' },
  });
  if (!emp2Login.ok) throw new Error(`Employee2 login failed: ${emp2Login.status} ${JSON.stringify(emp2Login.data)}`);
  const emp2Token = emp2Login.data.token;

  // 4) 人为插入一条 pending 提交（用于验证“审核中 -> 敲定”的数据流）
  const pendingAwardName = `个人奖项提交测试_${suffix}`;
  const awardTime = '2026-03-20';
  const levelId = 1;
  const pendingCertPath = cert1;

  await pool.query('DELETE FROM personal_award_submissions WHERE employee_id = ? AND status = \'pending\'', [emp1.data.id]);

  const [ins] = await pool.query(
    `
      INSERT INTO personal_award_submissions
        (employee_id, submission_type, target_award_id, level_id, award_time, award_name, certificate_path, status)
      VALUES (?, 'create', NULL, ?, ?, ?, ?, 'pending')
    `,
    [emp1.data.id, levelId, awardTime, pendingAwardName, pendingCertPath]
  );
  const submissionId = ins.insertId;

  // 5) 给员工2插入一条已敲定的个人奖项，用于验证“员工只能看自己的”
  const otherAwardName = `其他员工个人奖项_${suffix}`;
  await pool.query(
    `
      INSERT INTO personal_awards
        (employee_id, level_id, award_time, award_name, certificate_path, deleted_at)
      VALUES (?, ?, ?, ?, ?, NULL)
    `,
    [emp2.data.id, 2, awardTime, otherAwardName, cert2]
  );

  // 6) 员工1：查看 pending + personal_awards（应当没有敲定记录）
  const emp1Pending = await httpJson(
    `${apiBase}/api/employee/personal-award-submissions?status=pending`,
    { token: emp1Token }
  );
  if (!emp1Pending.ok) throw new Error(`emp1 pending fetch failed: ${emp1Pending.status} ${JSON.stringify(emp1Pending.data)}`);

  const emp1PersonalBefore = await httpJson(`${apiBase}/api/employee/personal-awards`, { token: emp1Token });
  if (!emp1PersonalBefore.ok) throw new Error(`emp1 personal before failed: ${emp1PersonalBefore.status} ${JSON.stringify(emp1PersonalBefore.data)}`);

  const pendingHas = Array.isArray(emp1Pending.data.items) && emp1Pending.data.items.some((x) => x.id === submissionId);
  const approvedHasBefore = Array.isArray(emp1PersonalBefore.data.items) && emp1PersonalBefore.data.items.some((x) => x.award_name === pendingAwardName);

  console.log('[verify] emp1 pending includes submission:', pendingHas);
  console.log('[verify] emp1 personal awards include pendingAward before approve:', approvedHasBefore);

  // 7) 管理员：approve
  const approveRes = await httpJson(`${apiBase}/api/admin/personal-award-submissions/${submissionId}/approve`, {
    method: 'POST',
    token: adminToken,
  });
  if (!approveRes.ok) throw new Error(`Approve failed: ${approveRes.status} ${JSON.stringify(approveRes.data)}`);

  // 8) 员工1：approve 后 personal_awards 应出现
  const emp1PersonalAfter = await httpJson(`${apiBase}/api/employee/personal-awards`, { token: emp1Token });
  if (!emp1PersonalAfter.ok) throw new Error(`emp1 personal after failed: ${emp1PersonalAfter.status} ${JSON.stringify(emp1PersonalAfter.data)}`);

  const approvedHasAfter = Array.isArray(emp1PersonalAfter.data.items) && emp1PersonalAfter.data.items.some((x) => x.award_name === pendingAwardName);
  const otherEmployeeVisible = Array.isArray(emp1PersonalAfter.data.items) && emp1PersonalAfter.data.items.some((x) => x.award_name === otherAwardName);

  console.log('[verify] emp1 personal awards include pendingAward after approve:', approvedHasAfter);
  console.log('[verify] emp1 personal awards includes other employee award (should be false):', otherEmployeeVisible);

  // 9) 权限校验：员工1下载员工2证书，应该被拒绝
  const forbiddenRes = await httpFetchRaw(`${apiBase}/api/files/${encodeURIComponent(cert2)}`, { token: emp1Token });
  console.log('[verify] emp1 download other employee cert status (should be 403):', forbiddenRes.status);

  // 10) 补充：员工1能下载自己的 pending/approved 证书
  const allowedRes = await httpFetchRaw(`${apiBase}/api/files/${encodeURIComponent(cert1)}`, { token: emp1Token });
  console.log('[verify] emp1 download own cert status (should be 200):', allowedRes.status);
}

main()
  .then(() => {
    console.log('[verify] done');
    process.exit(0);
  })
  .catch((err) => {
    console.error('[verify] failed', err);
    process.exit(1);
  });

