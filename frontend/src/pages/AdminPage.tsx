import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Layout,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Typography,
  Upload,
  message,
} from 'antd';
import type { UploadProps } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';

import { api } from '../api/client';
import { clearAuth } from '../auth/authStore';
import MeetingLedger from '../components/MeetingLedger';
import { formatDateOnly } from '../utils/formatDate';

const { Header, Content } = Layout;
const { Title, Text } = Typography;

const levels = [
  { id: 1, name: '国际级' },
  { id: 2, name: '国家级' },
  { id: 3, name: '省部级' },
  { id: 4, name: '市级' },
  { id: 5, name: '公司级' },
  { id: 6, name: '院级' },
];

type GroupAwardItem = {
  id: number;
  level_id: number;
  level_name: string;
  award_time: string;
  award_name: string;
  certificate_path: string;
};

type SubmissionItem = {
  id: number;
  employee_id: number;
  employee_name: string;
  submission_type: 'create' | 'update' | 'delete';
  target_award_id: number | null;
  level_id: number;
  level_name: string;
  award_time: string;
  award_name: string;
  certificate_path: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  created_at: string;
};

type EmployeeItem = {
  id: number;
  name: string;
  username: string;
  is_active: 0 | 1;
  created_at: string;
};

type AdminPersonalAwardItem = {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_username: string;
  level_id: number;
  level_name: string;
  award_time: string;
  award_name: string;
  certificate_path: string;
  created_at: string;
};

function submissionTypeLabel(t: SubmissionItem['submission_type']) {
  if (t === 'create') return '新增';
  if (t === 'update') return '编辑';
  return '删除';
}

export default function AdminPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [tabKey, setTabKey] = useState('group');
  const [moduleKey, setModuleKey] = useState<'awards' | 'meetings' | 'employees'>('awards');

  const [groupAwards, setGroupAwards] = useState<GroupAwardItem[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [allPersonalAwards, setAllPersonalAwards] = useState<AdminPersonalAwardItem[]>([]);
  const [personalLevelFilter, setPersonalLevelFilter] = useState<number | undefined>(undefined);
  const [personalSearchQ, setPersonalSearchQ] = useState('');

  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupEditingId, setGroupEditingId] = useState<number | null>(null);
  const [groupCertificateFile, setGroupCertificateFile] = useState<File | null>(null);
  const [groupForm] = Form.useForm();

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectTargetId, setRejectTargetId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');

  const [employeeForm] = Form.useForm();

  async function refreshGroup() {
    const res = await api.get('/api/admin/group-awards');
    setGroupAwards(res.data.items);
  }

  async function refreshSubmissions() {
    const res = await api.get('/api/admin/personal-award-submissions?status=pending');
    setSubmissions(res.data.items);
  }

  async function refreshEmployees() {
    const res = await api.get('/api/admin/employees');
    setEmployees(res.data.items);
  }

  async function refreshAllPersonalAwards() {
    const params: Record<string, string> = {};
    if (personalLevelFilter) params.levelId = String(personalLevelFilter);
    const q = personalSearchQ.trim();
    if (q) params.q = q;
    const res = await api.get('/api/admin/personal-awards', { params });
    setAllPersonalAwards(Array.isArray(res.data?.items) ? res.data.items : []);
  }

  function showAllPersonalLoadError(err: unknown) {
    const e = err as { response?: { status?: number; data?: { error?: string; message?: string } }; message?: string };
    const status = e?.response?.status;
    const body = e?.response?.data;
    const hint =
      body?.message ||
      body?.error ||
      e?.message ||
      (status === 401 ? '未登录或登录已过期，请重新用领导账号登录' : '') ||
      (status === 404 ? '接口不存在，请重启后端（npm start）后再试' : '') ||
      '请检查后端是否启动、数据库是否正常';
    message.error(`全员个人奖项加载失败：${hint}`);
  }

  useEffect(() => {
    let m: 'awards' | 'meetings' | 'employees' = 'awards';
    if (location.pathname.endsWith('/meetings')) m = 'meetings';
    else if (location.pathname.endsWith('/employees')) m = 'employees';
    setModuleKey(m);
  }, [location.pathname]);

  useEffect(() => {
    refreshGroup().catch(() => message.error('团体奖项加载失败'));
    refreshSubmissions().catch(() => message.error('个人奖项待审加载失败'));
    refreshEmployees().catch(() => message.error('员工列表加载失败'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (tabKey !== 'allPersonal') return;
    refreshAllPersonalAwards().catch((err) => showAllPersonalLoadError(err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabKey]);

  // 员工管理已迁出奖项子 Tab，避免仍停留在已删除的 tabKey
  useEffect(() => {
    if (moduleKey === 'awards' && tabKey === 'employees') setTabKey('group');
  }, [moduleKey, tabKey]);

  async function downloadCertificate(certificatePath: string) {
    try {
      const res = await api.get(`/api/files/${encodeURIComponent(certificatePath)}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank');
    } catch (err: any) {
      message.error(err?.response?.data?.error || '证书获取失败');
    }
  }

  function openGroupCreate() {
    setGroupEditingId(null);
    setGroupCertificateFile(null);
    groupForm.resetFields();
    groupForm.setFieldsValue({ level_id: levels[0].id, award_time: '', award_name: '' });
    setGroupModalOpen(true);
  }

  function openGroupEdit(item: GroupAwardItem) {
    setGroupEditingId(item.id);
    setGroupCertificateFile(null); // 编辑需要重新上传（后端要求）
    groupForm.setFieldsValue({
      level_id: item.level_id,
      award_time: formatDateOnly(item.award_time),
      award_name: item.award_name,
    });
    setGroupModalOpen(true);
  }

  const groupUploadProps: UploadProps = {
    accept: 'image/*,application/pdf',
    maxCount: 1,
    beforeUpload: (file) => {
      setGroupCertificateFile(file as File);
      return false;
    },
    onRemove: () => {
      setGroupCertificateFile(null);
    },
  };

  async function submitGroupModal() {
    const values = await groupForm.validateFields();
    const { level_id, award_time, award_name } = values as {
      level_id: number;
      award_time: string;
      award_name: string;
    };

    if (!groupCertificateFile) {
      message.error('请上传证书文件（图片或PDF）');
      return;
    }

    const fd = new FormData();
    fd.append('level_id', String(level_id));
    fd.append('award_time', String(award_time));
    fd.append('award_name', String(award_name));
    fd.append('certificate', groupCertificateFile);

    if (groupEditingId) {
      await api.put(`/api/admin/group-awards/${groupEditingId}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      message.success('团体奖项已更新');
    } else {
      await api.post('/api/admin/group-awards', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      message.success('团体奖项已新增');
    }

    setGroupModalOpen(false);
    setGroupEditingId(null);
    setGroupCertificateFile(null);
    await refreshGroup();
  }

  async function deleteGroupAward(id: number) {
    Modal.confirm({
      title: '确认删除？',
      content: '删除后该团体奖项记录将从系统中移除。',
      okText: '删除',
      cancelText: '取消',
      onOk: async () => {
        await api.delete(`/api/admin/group-awards/${id}`);
        message.success('已删除');
        await refreshGroup();
      },
    });
  }

  async function approveSubmission(id: number) {
    await api.post(`/api/admin/personal-award-submissions/${id}/approve`);
    message.success('已批准');
    await refreshSubmissions();
    refreshAllPersonalAwards().catch(() => {});
  }

  async function rejectSubmission() {
    if (!rejectTargetId) return;
    const rid = rejectTargetId;
    const reason = rejectReason.trim();
    await api.post(`/api/admin/personal-award-submissions/${rid}/reject`, { rejection_reason: reason });
    message.success('已驳回');
    setRejectModalOpen(false);
    setRejectReason('');
    setRejectTargetId(null);
    await refreshSubmissions();
  }

  async function disableEmployee(id: number) {
    Modal.confirm({
      title: '禁用该员工？',
      content: '禁用后该员工将无法登录（数据不会被删除）。',
      okText: '禁用',
      cancelText: '取消',
      onOk: async () => {
        await api.delete(`/api/admin/employees/${id}`);
        message.success('已禁用');
        await refreshEmployees();
      },
    });
  }

  const groupColumns = useMemo(
    () => [
      { title: '级别', dataIndex: 'level_name', key: 'level_name' },
      { title: '获奖名称', dataIndex: 'award_name', key: 'award_name' },
      {
        title: '获奖时间',
        dataIndex: 'award_time',
        key: 'award_time',
        render: (v: string) => formatDateOnly(v),
      },
      {
        title: '操作',
        key: 'actions',
        render: (_: any, record: GroupAwardItem) => (
          <Space>
            <Button onClick={() => downloadCertificate(record.certificate_path)}>证书</Button>
            <Button onClick={() => openGroupEdit(record)}>编辑</Button>
            <Button danger onClick={() => deleteGroupAward(record.id)}>
              删除
            </Button>
          </Space>
        ),
      },
    ],
    []
  );

  const submissionColumns = useMemo(
    () => [
      { title: '员工', dataIndex: 'employee_name', key: 'employee_name' },
      { title: '类型', dataIndex: 'submission_type', key: 'submission_type', render: (v: any) => submissionTypeLabel(v) },
      { title: '级别', dataIndex: 'level_name', key: 'level_name' },
      { title: '获奖名称', dataIndex: 'award_name', key: 'award_name' },
      {
        title: '获奖时间',
        dataIndex: 'award_time',
        key: 'award_time',
        render: (v: string) => formatDateOnly(v),
      },
      {
        title: '证书',
        key: 'certificate',
        render: (_: any, record: SubmissionItem) =>
          record.certificate_path ? (
            <Button size="small" onClick={() => downloadCertificate(record.certificate_path!)}>
              查看
            </Button>
          ) : (
            <Text type="secondary">无</Text>
          ),
      },
      {
        title: '操作',
        key: 'actions',
        render: (_: any, record: SubmissionItem) => (
          <Space>
            <Button type="primary" onClick={() => approveSubmission(record.id)}>
              通过
            </Button>
            <Button
              danger
              onClick={() => {
                setRejectTargetId(record.id);
                setRejectReason('');
                setRejectModalOpen(true);
              }}
            >
              驳回
            </Button>
          </Space>
        ),
      },
    ],
    []
  );

  const allPersonalColumns = useMemo(
    () => [
      { title: '员工姓名', dataIndex: 'employee_name', key: 'employee_name', width: 120 },
      { title: '登录账号', dataIndex: 'employee_username', key: 'employee_username', width: 140 },
      { title: '级别', dataIndex: 'level_name', key: 'level_name', width: 100 },
      { title: '获奖名称', dataIndex: 'award_name', key: 'award_name' },
      {
        title: '获奖时间',
        dataIndex: 'award_time',
        key: 'award_time',
        width: 120,
        render: (v: string) => formatDateOnly(v),
      },
      {
        title: '证书',
        key: 'certificate',
        width: 100,
        render: (_: unknown, record: AdminPersonalAwardItem) => (
          <Button size="small" onClick={() => downloadCertificate(record.certificate_path)}>
            查看
          </Button>
        ),
      },
    ],
    []
  );

  const employeeColumns = useMemo(
    () => [
      { title: '员工姓名', dataIndex: 'name', key: 'name' },
      { title: '账号(用户名)', dataIndex: 'username', key: 'username' },
      {
        title: '状态',
        key: 'status',
        render: (_: any, record: EmployeeItem) => (record.is_active === 1 ? <Text type="success">启用</Text> : <Text type="secondary">禁用</Text>),
      },
      { title: '创建时间', dataIndex: 'created_at', key: 'created_at' },
      {
        title: '操作',
        key: 'actions',
        render: (_: any, record: EmployeeItem) => (
          <Space>
            <Button disabled={record.is_active === 0} danger onClick={() => disableEmployee(record.id)}>
              禁用
            </Button>
          </Space>
        ),
      },
    ],
    []
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header style={{ background: '#fff', display: 'flex', alignItems: 'center' }}>
        <Space>
          <Title level={4} style={{ margin: 0 }}>
            领导后台
          </Title>
          <Text type="secondary">奖项管理、会议台账、员工账号维护</Text>
        </Space>
        <div style={{ marginLeft: 'auto' }}>
          <Space>
            <Button onClick={() => navigate('/admin')}>工作台</Button>
            <Button
              onClick={() => {
                clearAuth();
                navigate('/login');
              }}
            >
              退出登录
            </Button>
          </Space>
        </div>
      </Header>

      <Content style={{ padding: 24 }}>
        <Tabs
          activeKey={moduleKey}
          onChange={(k) => {
            const next = k as 'awards' | 'meetings' | 'employees';
            setModuleKey(next);
            if (next === 'meetings') navigate('/admin/meetings');
            else if (next === 'employees') navigate('/admin/employees');
            else navigate('/admin/awards');
          }}
          items={[
            { key: 'awards', label: '奖项模块' },
            { key: 'meetings', label: '会议台账' },
            { key: 'employees', label: '员工账号管理' },
          ]}
        />

        {moduleKey === 'awards' ? (
          <>
            <Tabs
              activeKey={tabKey}
              onChange={setTabKey}
              items={[
                { key: 'group', label: '团体奖项管理' },
                { key: 'allPersonal', label: '全员个人奖项' },
                { key: 'review', label: `个人奖项审核${submissions.length ? `（${submissions.length}待审）` : ''}` },
              ]}
            />

            <div style={{ marginTop: 16 }}>
              {tabKey === 'group' ? (
                <Space direction="vertical" size="large" style={{ width: '100%' }}>
                  <Alert
                    type="info"
                    showIcon
                    message="说明"
                    description="团体奖项可由领导录入/维护；员工端仅可查看。编辑时需要重新上传证书（与后端要求一致）。"
                  />

                  <Button type="primary" onClick={openGroupCreate}>
                    新增团体奖项
                  </Button>

                  <Table rowKey="id" columns={groupColumns} dataSource={groupAwards} pagination={{ pageSize: 20 }} />
                </Space>
              ) : null}

              {tabKey === 'allPersonal' ? (
                <Space direction="vertical" size="large" style={{ width: '100%' }}>
                  <Alert
                    type="info"
                    showIcon
                    message="全员个人奖项"
                    description="展示所有员工已通过审核、已敲定的个人奖项（不含待审与已驳回）。可筛选级别或按姓名/账号/获奖名称搜索。"
                  />
                  <Space wrap align="center">
                    <Text type="secondary">级别</Text>
                    <Select
                      allowClear
                      placeholder="全部级别"
                      style={{ width: 140 }}
                      value={personalLevelFilter}
                      onChange={(v) => setPersonalLevelFilter(v)}
                      options={levels.map((l) => ({ value: l.id, label: l.name }))}
                    />
                    <Input
                      allowClear
                      placeholder="搜索：员工姓名、登录账号或获奖名称"
                      style={{ width: 320 }}
                      value={personalSearchQ}
                      onChange={(e) => setPersonalSearchQ(e.target.value)}
                      onPressEnter={() => refreshAllPersonalAwards().catch((err) => showAllPersonalLoadError(err))}
                    />
                    <Button
                      type="primary"
                      onClick={() => refreshAllPersonalAwards().catch((err) => showAllPersonalLoadError(err))}
                    >
                      查询 / 刷新
                    </Button>
                  </Space>
                  <Table
                    rowKey="id"
                    columns={allPersonalColumns}
                    dataSource={allPersonalAwards}
                    pagination={{ pageSize: 20, showSizeChanger: true }}
                  />
                  {allPersonalAwards.length === 0 ? (
                    <Text type="secondary">暂无记录（或调整筛选后点「查询 / 刷新」）</Text>
                  ) : null}
                </Space>
              ) : null}

              {tabKey === 'review' ? (
                <Space direction="vertical" size="large" style={{ width: '100%' }}>
                  <Alert
                    type="warning"
                    showIcon
                    message="个人奖项待审"
                    description="审核通过会把提交落到员工的个人奖项数据；驳回不会修改已敲定数据。"
                  />
                  <Space>
                    <Button onClick={() => refreshSubmissions().catch(() => message.error('刷新失败'))}>
                      刷新待审列表
                    </Button>
                  </Space>
                  <Table rowKey="id" columns={submissionColumns} dataSource={submissions} pagination={{ pageSize: 20 }} />
                  {submissions.length === 0 ? <Text type="secondary">暂无待审提交</Text> : null}
                </Space>
              ) : null}

            </div>

            <Modal
              title={groupEditingId ? '编辑团体奖项' : '新增团体奖项'}
              open={groupModalOpen}
              onCancel={() => setGroupModalOpen(false)}
              onOk={() => submitGroupModal()}
              okText="保存"
              destroyOnClose
            >
              <Form form={groupForm} layout="vertical" initialValues={{ level_id: levels[0].id, award_time: '', award_name: '' }}>
                <Form.Item label="级别" name="level_id" rules={[{ required: true, message: '请选择级别' }]}>
                  <Select options={levels.map((l) => ({ value: l.id, label: l.name }))} />
                </Form.Item>
                <Form.Item label="获奖时间" name="award_time" rules={[{ required: true, message: '请输入获奖时间' }]}>
                  <Input type="date" />
                </Form.Item>
                <Form.Item label="获奖名称" name="award_name" rules={[{ required: true, message: '请输入获奖名称' }]}>
                  <Input />
                </Form.Item>
                <Form.Item label="证书扫描件（图片或PDF）" required>
                  <Upload {...groupUploadProps}>
                    <Button>选择文件</Button>
                  </Upload>
                  {groupCertificateFile ? (
                    <Text type="secondary" style={{ marginLeft: 8 }}>
                      已选择：{groupCertificateFile.name}
                    </Text>
                  ) : (
                    <Text type="secondary" style={{ marginLeft: 8 }}>
                      尚未选择文件
                    </Text>
                  )}
                </Form.Item>
              </Form>
            </Modal>

            <Modal
              title="驳回原因"
              open={rejectModalOpen}
              onCancel={() => setRejectModalOpen(false)}
              onOk={() => rejectSubmission()}
              okText="确认驳回"
              cancelText="取消"
              destroyOnClose
            >
              <Text type="secondary">请填写驳回原因（会展示给员工）。</Text>
              <div style={{ marginTop: 12 }}>
                <Input.TextArea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={4}
                  placeholder="例如：证书信息与系统填写不一致"
                />
              </div>
            </Modal>
          </>
        ) : moduleKey === 'meetings' ? (
          <div style={{ marginTop: 16 }}>
            <Card title="会议台账">
              <MeetingLedger isAdmin />
            </Card>
          </div>
        ) : (
          <div style={{ marginTop: 16 }}>
            <Space direction="vertical" size="large" style={{ width: '100%' }}>
              <Alert
                type="info"
                showIcon
                message="员工账号管理"
                description="创建员工登录账号后，员工可使用账号密码在员工端登录；禁用后该账号无法登录。"
              />
              <Card title="新增员工账号">
                <Form
                  form={employeeForm}
                  layout="vertical"
                  onFinish={async (values) => {
                    const { name, username, password } = values as { name: string; username: string; password: string };
                    try {
                      await api.post('/api/admin/employees', { name, username, password });
                      message.success('员工已创建');
                      employeeForm.resetFields();
                      await refreshEmployees();
                    } catch (err: any) {
                      message.error(err?.response?.data?.error || '创建失败');
                    }
                  }}
                  initialValues={{ username: '' }}
                >
                  <Form.Item label="员工姓名" name="name" rules={[{ required: true, message: '请输入员工姓名' }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="账号(用户名)" name="username" rules={[{ required: true, message: '请输入账号/用户名' }]}>
                    <Input placeholder="可以与姓名一致" />
                  </Form.Item>
                  <Form.Item label="初始密码" name="password" rules={[{ required: true, message: '请输入密码' }]}>
                    <Input.Password />
                  </Form.Item>
                  <Button type="primary" htmlType="submit">
                    创建员工
                  </Button>
                </Form>
              </Card>

              <Table rowKey="id" columns={employeeColumns} dataSource={employees} pagination={{ pageSize: 20 }} />
            </Space>
          </div>
        )}
      </Content>
    </Layout>
  );
}

