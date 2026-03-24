import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Collapse,
  Form,
  Input,
  Layout,
  Modal,
  Space,
  Typography,
  Upload,
  message,
  Select,
} from 'antd';
import { UploadProps } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';

import { api } from '../api/client';
import { clearAuth } from '../auth/authStore';
import MeetingLedger from '../components/MeetingLedger';
import { formatDateOnly } from '../utils/formatDate';
import './portal.css';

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
  award_time: string; // YYYY-MM-DD
  award_name: string;
  certificate_path: string;
};

type PersonalAwardItem = {
  id: number;
  employee_id: number;
  level_id: number;
  level_name: string;
  award_time: string;
  award_name: string;
  certificate_path: string;
};

type SubmissionItem = {
  id: number;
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

/** 奖项模块内：入口双卡片 → 团体奖项 / 我的个人奖项 */
type AwardsHubSection = 'hub' | 'group' | 'personal';

function IconUsersTeam() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path
        d="M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M3 20v-1a4 4 0 0 1 4-4h2M21 20v-1a4 4 0 0 0-4-4h-2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconPersonAward() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M6 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M12 2v2M12 14v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export default function EmployeePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [moduleKey, setModuleKey] = useState<'awards' | 'meetings'>('awards');
  const [awardsSection, setAwardsSection] = useState<AwardsHubSection>('hub');
  const [personalFormOpen, setPersonalFormOpen] = useState(false);
  const [groupAwards, setGroupAwards] = useState<GroupAwardItem[]>([]);
  const [personalAwards, setPersonalAwards] = useState<PersonalAwardItem[]>([]);
  const [pendingSubs, setPendingSubs] = useState<SubmissionItem[]>([]);
  const [rejectedSubs, setRejectedSubs] = useState<SubmissionItem[]>([]);

  const [form] = Form.useForm();
  const [editMode, setEditMode] = useState<'create' | 'update'>('create');
  const [editingAwardId, setEditingAwardId] = useState<number | null>(null);
  const [certificateFile, setCertificateFile] = useState<File | null>(null);

  const latestPending = pendingSubs[0] || null;
  const latestRejected = !latestPending ? rejectedSubs[0] || null : null;
  // 只锁定“同一目标奖项”自己的重复提交；不再因为存在任意一条审核中就禁用其它奖项。
  const pendingTargetIds = useMemo(() => {
    const s = new Set<number>();
    for (const sub of pendingSubs) {
      if (sub.target_award_id != null) s.add(sub.target_award_id);
    }
    return s;
  }, [pendingSubs]);

  function isTargetLocked(targetAwardId: number) {
    return pendingTargetIds.has(targetAwardId);
  }

  const isFormLocked =
    editMode === 'update' && editingAwardId != null ? isTargetLocked(editingAwardId) : false;

  const groupAwardsByLevel = useMemo(() => {
    const map = new Map<number, GroupAwardItem[]>();
    for (const item of groupAwards) {
      const arr = map.get(item.level_id) || [];
      arr.push(item);
      map.set(item.level_id, arr);
    }
    return levels.map((l) => ({ level: l, items: map.get(l.id) || [] }));
  }, [groupAwards]);

  const personalAwardsByLevel = useMemo(() => {
    const map = new Map<number, PersonalAwardItem[]>();
    for (const item of personalAwards) {
      const arr = map.get(item.level_id) || [];
      arr.push(item);
      map.set(item.level_id, arr);
    }
    return levels.map((l) => ({ level: l, items: map.get(l.id) || [] }));
  }, [personalAwards]);

  async function refreshAll() {
    const [gRes, pRes, pendRes, rejRes] = await Promise.all([
      api.get('/api/group-awards'),
      api.get('/api/employee/personal-awards'),
      api.get('/api/employee/personal-award-submissions?status=pending'),
      api.get('/api/employee/personal-award-submissions?status=rejected'),
    ]);

    setGroupAwards(gRes.data.items);
    setPersonalAwards(pRes.data.items);
    setPendingSubs(pendRes.data.items);
    setRejectedSubs(rejRes.data.items);
  }

  useEffect(() => {
    const m = location.pathname.endsWith('/meetings') ? 'meetings' : 'awards';
    setModuleKey(m);
    if (m === 'awards') {
      setAwardsSection('hub');
      setPersonalFormOpen(false);
    }
  }, [location.pathname]);

  useEffect(() => {
    refreshAll().catch(() => message.error('加载失败，请重试'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function downloadCertificate(certificatePath: string) {
    try {
      const res = await api.get(`/api/files/${encodeURIComponent(certificatePath)}`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank');
    } catch (err: any) {
      message.error(err?.response?.data?.error || '证书获取失败');
    }
  }

  function startCreate() {
    setEditMode('create');
    setEditingAwardId(null);
    setCertificateFile(null);
    form.resetFields();
    form.setFieldsValue({ level_id: levels[0].id, award_time: '', award_name: '' });
  }

  function startUpdate(item: PersonalAwardItem) {
    setEditMode('update');
    setEditingAwardId(item.id);
    setCertificateFile(null);
    form.setFieldsValue({
      level_id: item.level_id,
      award_time: formatDateOnly(item.award_time),
      award_name: item.award_name,
    });
  }

  // 弹窗打开后确保编辑态表单已写入（避免 Modal 内 Form 未挂载时 setFieldsValue 未生效）
  useEffect(() => {
    if (!personalFormOpen || editMode !== 'update' || editingAwardId == null) return;
    const item = personalAwards.find((a) => a.id === editingAwardId);
    if (!item) return;
    form.setFieldsValue({
      level_id: item.level_id,
      award_time: formatDateOnly(item.award_time),
      award_name: item.award_name,
    });
  }, [personalFormOpen, editMode, editingAwardId, personalAwards, form]);

  const uploadProps: UploadProps = {
    accept: 'image/*,application/pdf',
    maxCount: 1,
    beforeUpload: (file) => {
      setCertificateFile(file as File);
      return false; // 阻止自动上传，由提交按钮统一提交
    },
    onRemove: () => {
      setCertificateFile(null);
    },
  };

  async function submitCreateOrUpdate() {
    const values = await form.validateFields();
    const { level_id, award_time, award_name } = values as {
      level_id: number;
      award_time: string;
      award_name: string;
    };

    if (!certificateFile) {
      message.error('请上传获奖证书扫描件（图片或PDF）');
      return;
    }

    // 避免对同一条个人奖项重复发起 update 审核
    if (isFormLocked) {
      message.warning('该奖项已有审核中的申请，暂不允许重复提交');
      return;
    }

    const fd = new FormData();
    fd.append('submission_type', editMode);
    fd.append('level_id', String(level_id));
    fd.append('award_time', String(award_time));
    fd.append('award_name', String(award_name));
    fd.append('certificate', certificateFile);
    if (editMode === 'update' && editingAwardId) {
      fd.append('target_award_id', String(editingAwardId));
    }

    await api.post('/api/employee/personal-award-submissions', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });

    message.success('已提交审核');
    startCreate();
    setPersonalFormOpen(false);
    await refreshAll();
  }

  async function submitDelete(personalAwardId: number) {
    // 避免对同一条个人奖项重复发起 delete 审核
    if (isTargetLocked(personalAwardId)) {
      message.warning('该奖项已有审核中的申请，暂不允许重复提交');
      return;
    }

    Modal.confirm({
      title: '确认删除申请？',
      content: '删除属于“待领导审核”的申请流程，提交后不会立刻删除已敲定数据。',
      okText: '确认提交',
      cancelText: '取消',
      onOk: async () => {
        const fd = new FormData();
        fd.append('submission_type', 'delete');
        fd.append('target_award_id', String(personalAwardId));
        await api.post('/api/employee/personal-award-submissions', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        message.success('已提交删除申请');
        await refreshAll();
      },
    });
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header style={{ background: '#fff', display: 'flex', alignItems: 'center' }}>
        <Space>
          <Title level={4} style={{ margin: 0 }}>
            员工端
          </Title>
          <Text type="secondary">查看团体奖项、维护个人奖项；切换模块请点「工作台」</Text>
        </Space>
        <div style={{ marginLeft: 'auto' }}>
          <Space>
            <Button onClick={() => navigate('/employee')}>工作台</Button>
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
        {latestPending ? (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message="审核中"
            description={`${latestPending.level_name} - ${latestPending.award_name}（${formatDateOnly(latestPending.award_time)}）`}
          />
        ) : latestRejected ? (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message="你的上一条申请被驳回"
            description={latestRejected.rejection_reason || '无详细原因'}
          />
        ) : null}

        {moduleKey === 'awards' ? (
          <>
            {awardsSection === 'hub' ? (
              <>
                <div style={{ maxWidth: 960, margin: '0 auto 24px' }}>
                  <Title level={4} style={{ marginBottom: 8 }}>
                    奖项模块
                  </Title>
                  <Text type="secondary">请选择要查看的内容</Text>
                </div>
                <div className="portal-grid" style={{ maxWidth: 960 }}>
                  <button type="button" className="portal-card" onClick={() => setAwardsSection('group')}>
                    <div
                      className="portal-card-icon"
                      style={{ background: 'linear-gradient(135deg, #1677ff 0%, #4096ff 100%)' }}
                    >
                      <IconUsersTeam />
                    </div>
                    <div className="portal-card-text">
                      <div className="portal-card-title">团体奖项</div>
                      <div className="portal-card-desc">按级别查看院内团体获奖情况（只读）</div>
                    </div>
                  </button>
                  <button type="button" className="portal-card" onClick={() => setAwardsSection('personal')}>
                    <div
                      className="portal-card-icon"
                      style={{ background: 'linear-gradient(135deg, #fa8c16 0%, #ffc069 100%)' }}
                    >
                      <IconPersonAward />
                    </div>
                    <div className="portal-card-text">
                      <div className="portal-card-title">我的个人奖项</div>
                      <div className="portal-card-desc">查看已敲定记录，新增或申请变更（需领导审核）</div>
                    </div>
                  </button>
                </div>
              </>
            ) : awardsSection === 'group' ? (
              <Space direction="vertical" size="large" style={{ width: '100%' }}>
                <div>
                  <Button type="link" onClick={() => setAwardsSection('hub')} style={{ paddingLeft: 0 }}>
                    ← 返回奖项首页
                  </Button>
                </div>
                <Card title="团体奖项（只读）">
                  <Collapse accordion>
                    {groupAwardsByLevel.map(({ level, items }) => (
                      <Collapse.Panel header={`${level.name}（${items.length}条）`} key={level.id}>
                        {items.length === 0 ? (
                          <Text type="secondary">暂无记录</Text>
                        ) : (
                          <Space direction="vertical" style={{ width: '100%' }} size={8}>
                            {items.map((it) => (
                              <div
                                key={it.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 12,
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 600 }}>{it.award_name}</div>
                                  <div style={{ color: '#666' }}>{formatDateOnly(it.award_time)}</div>
                                </div>
                                <Button onClick={() => downloadCertificate(it.certificate_path)}>查看证书</Button>
                              </div>
                            ))}
                          </Space>
                        )}
                      </Collapse.Panel>
                    ))}
                  </Collapse>
                </Card>
              </Space>
            ) : (
              <Space direction="vertical" size="large" style={{ width: '100%' }}>
                <Card
                  title={
                    <Space align="center">
                      <Button type="link" onClick={() => setAwardsSection('hub')} style={{ paddingLeft: 0 }}>
                        ← 返回
                      </Button>
                      <span style={{ fontSize: 16, fontWeight: 600 }}>我的个人奖项</span>
                    </Space>
                  }
                  extra={
                    <Button
                      type="primary"
                      onClick={() => {
                        startCreate();
                        setPersonalFormOpen(true);
                      }}
                    >
                      新增
                    </Button>
                  }
                >
                  <Collapse accordion>
                    {personalAwardsByLevel.map(({ level, items }) => (
                      <Collapse.Panel header={`${level.name}（${items.length}条）`} key={level.id}>
                        {items.length === 0 ? (
                          <Text type="secondary">暂无记录</Text>
                        ) : (
                          <Space direction="vertical" style={{ width: '100%' }} size={8}>
                            {items.map((it) => (
                              <div
                                key={it.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 12,
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 600 }}>{it.award_name}</div>
                                  <div style={{ color: '#666' }}>{formatDateOnly(it.award_time)}</div>
                                </div>
                                <Space>
                                  <Button onClick={() => downloadCertificate(it.certificate_path)}>查看证书</Button>
                                  <Button
                                    disabled={isTargetLocked(it.id)}
                                    onClick={() => {
                                      startUpdate(it);
                                      setPersonalFormOpen(true);
                                    }}
                                  >
                                    编辑
                                  </Button>
                                  <Button disabled={isTargetLocked(it.id)} danger onClick={() => submitDelete(it.id)}>
                                    删除申请
                                  </Button>
                                </Space>
                              </div>
                            ))}
                          </Space>
                        )}
                      </Collapse.Panel>
                    ))}
                  </Collapse>
                </Card>

                <Modal
                  title={editMode === 'create' ? '新增个人奖项申请' : '编辑个人奖项（提交审核）'}
                  open={personalFormOpen}
                  onCancel={() => {
                    setPersonalFormOpen(false);
                    startCreate();
                    setCertificateFile(null);
                  }}
                  footer={[
                    <Button
                      key="cancel"
                      onClick={() => {
                        setPersonalFormOpen(false);
                        startCreate();
                        setCertificateFile(null);
                      }}
                    >
                      取消
                    </Button>,
                    <Button
                      key="ok"
                      type="primary"
                      disabled={isFormLocked}
                      onClick={() => {
                        form.submit();
                      }}
                    >
                      {editMode === 'create' ? '提交新增申请' : '提交编辑申请'}
                    </Button>,
                  ]}
                  width={560}
                >
                  <Form
                    form={form}
                    layout="vertical"
                    onFinish={() => {
                      submitCreateOrUpdate().catch(() => message.error('提交失败'));
                    }}
                    initialValues={{ level_id: levels[0].id, award_time: '', award_name: '' }}
                  >
                    <Form.Item label="级别" name="level_id" rules={[{ required: true, message: '请选择级别' }]}>
                      <Select
                        disabled={isFormLocked}
                        options={levels.map((l) => ({ value: l.id, label: l.name }))}
                      />
                    </Form.Item>

                    <Form.Item label="获奖时间" name="award_time" rules={[{ required: true, message: '请输入获奖时间' }]}>
                      <Input disabled={isFormLocked} type="date" />
                    </Form.Item>

                    <Form.Item label="获奖名称" name="award_name" rules={[{ required: true, message: '请输入获奖名称' }]}>
                      <Input disabled={isFormLocked} placeholder="例如：优秀员工奖" />
                    </Form.Item>

                    <Form.Item label="获奖证书扫描件（图片或PDF）" required>
                      <Upload {...uploadProps}>
                        <Button disabled={isFormLocked}>选择证书文件</Button>
                      </Upload>
                      {certificateFile ? (
                        <Text type="secondary" style={{ marginLeft: 8 }}>
                          已选择：{certificateFile.name}
                        </Text>
                      ) : (
                        <Text type="secondary" style={{ marginLeft: 8 }}>
                          尚未选择文件
                        </Text>
                      )}
                    </Form.Item>

                    {editMode === 'update' && editingAwardId ? (
                      <Text type="secondary" style={{ display: 'block', marginTop: 0 }}>
                        正在编辑记录 ID：{editingAwardId}
                      </Text>
                    ) : null}
                  </Form>
                </Modal>
              </Space>
            )}
          </>
        ) : (
          <div style={{ marginTop: 16 }}>
            <MeetingLedger isAdmin={false} />
          </div>
        )}
      </Content>
    </Layout>
  );
}

