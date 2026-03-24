import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Typography,
  Upload,
  message,
} from 'antd';
import type { UploadFile } from 'antd/es/upload/interface';
import dayjs from 'dayjs';

import { api } from '../api/client';
import { formatDateOnly } from '../utils/formatDate';

const { TextArea } = Input;
const { Title } = Typography;

type MeetingTypeItem = { id: number; name: string; sort_order: number };

type MeetingItem = {
  id: number;
  meeting_type_id: number;
  meeting_type_name: string;
  theme: string;
  meeting_time: string;
  location: string;
  chairman: string;
  agenda: string | null;
  department: string;
  meeting_signature_count: number;
  attendance_ratio: string;
  created_at: string;
};

type MeetingAttachments = {
  photos: string[];
  signinSheet: string | null;
};

function fileExtLower(filePath: string) {
  const idx = filePath.lastIndexOf('.');
  if (idx === -1) return '';
  return filePath.slice(idx + 1).toLowerCase();
}

function dateToYMD(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function MeetingLedger({ isAdmin }: { isAdmin: boolean }) {
  const [meetingTypes, setMeetingTypes] = useState<MeetingTypeItem[]>([]);
  const [newTypeName, setNewTypeName] = useState('');

  type DateMode = 'year' | 'month' | 'quarter';
  type DateScope = {
    year: number;
    mode: DateMode;
    month?: number | null;
    quarter?: number | null;
  };

  const DEPT_OPTIONS = ['通信所', '信号所', '信息所', '全体员工'] as const;
  type DeptOption = (typeof DEPT_OPTIONS)[number];

  const quarterLabels = ['第一季度', '第二季度', '第三季度', '第四季度'] as const;

  // 时间段选择（不用日历表）
  const [meetingYears, setMeetingYears] = useState<number[]>([]);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [dateMode, setDateMode] = useState<DateMode>('year');
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedQuarter, setSelectedQuarter] = useState<number | null>(null);

  // 列表筛选
  const [dept, setDept] = useState<DeptOption | undefined>(undefined);
  const [q, setQ] = useState('');
  const [typeId, setTypeId] = useState<number | undefined>(undefined);

  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [tablePage, setTablePage] = useState<number>(1);

  // 新增会议表单
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm] = Form.useForm();
  const [photoFileList, setPhotoFileList] = useState<UploadFile[]>([]);
  const [signinFileList, setSigninFileList] = useState<UploadFile[]>([]);

  // 附件预览
  const [attachModalOpen, setAttachModalOpen] = useState(false);
  const [attachLoading, setAttachLoading] = useState(false);
  const [activeMeetingId, setActiveMeetingId] = useState<number | null>(null);
  const [attachments, setAttachments] = useState<MeetingAttachments>({ photos: [], signinSheet: null });
  const [previewUrlMap, setPreviewUrlMap] = useState<Record<string, string>>({});

  async function refreshMeetingTypes() {
    const res = await api.get('/api/meeting-types');
    setMeetingTypes(res.data.items || []);
  }

  async function refreshMeetingYears() {
    const res = await api.get('/api/meeting-years');
    const years = (res.data.items || [])
      .map((x: any) => Number(x))
      .filter((y: number) => Number.isFinite(y));
    const list = years.length ? years : [2026];
    setMeetingYears(list);

    // 如果 2026 不在库里，则回退到最新年份
    const nextYear = list.includes(selectedYear) ? selectedYear : list[0];
    setSelectedYear(nextYear);
    setDateMode('year');
    setSelectedMonth(null);
    setSelectedQuarter(null);
    return nextYear;
  }

  function buildScopeFromState(): DateScope {
    return {
      year: selectedYear,
      mode: dateMode,
      month: selectedMonth,
      quarter: selectedQuarter,
    };
  }

  function scopeToFromTo(scope: DateScope) {
    const y = scope.year;
    if (scope.mode === 'year') {
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    }

    if (scope.mode === 'month') {
      const m = scope.month ?? 1;
      const mStr = String(m).padStart(2, '0');
      const from = `${y}-${mStr}-01`;
      const to = dayjs(from).endOf('month').format('YYYY-MM-DD');
      return { from, to };
    }

    const q = scope.quarter ?? 1;
    const startMonth = (q - 1) * 3 + 1;
    const startMonthStr = String(startMonth).padStart(2, '0');
    const from = `${y}-${startMonthStr}-01`;
    const to = dayjs(from).add(2, 'month').endOf('month').format('YYYY-MM-DD');
    return { from, to };
  }

  function scopeToTitle(scope: DateScope) {
    if (scope.mode === 'year') return `${scope.year}年`;
    if (scope.mode === 'month') return `${scope.year}年${scope.month ?? 1}月`;
    const q = scope.quarter ?? 1;
    return `${scope.year}年${quarterLabels[q - 1]}`;
  }

  async function refreshMeetings(scopeOverride?: DateScope) {
    setTablePage(1);
    setLoading(true);
    try {
      const scope = scopeOverride || buildScopeFromState();
      const { from, to } = scopeToFromTo(scope);
      const params: Record<string, string> = {
        from,
        to,
      };
      if (dept) params.dept = dept;
      if (q.trim()) params.q = q.trim();
      if (typeId) params.typeId = String(typeId);

      const res = await api.get('/api/meetings', { params });
      setMeetings(res.data.items || []);
    } catch {
      message.error('会议台账加载失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        await refreshMeetingTypes();
        const nextYear = await refreshMeetingYears();
        await refreshMeetings({ year: nextYear, mode: 'year' });
      } catch {
        // eslint-disable-next-line no-console
        console.error('[MeetingLedger init]', 'failed');
        message.error('页面初始化失败');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addMeetingType() {
    const n = newTypeName.trim();
    if (!n) {
      message.warning('请输入会议类型名称');
      return;
    }
    try {
      await api.post('/api/admin/meeting-types', { name: n, sort_order: meetingTypes.length + 1 });
      setNewTypeName('');
      await refreshMeetingTypes();
      message.success('会议类型已新增');
    } catch (err: any) {
      message.error(err?.response?.data?.error || '新增失败');
    }
  }

  async function deleteMeetingType(typeId: number) {
    Modal.confirm({
      title: '确认删除？',
      content: '删除后该会议类型的记录可能无法继续使用（若有会议引用将被后端阻止）。',
      okText: '删除',
      cancelText: '取消',
      onOk: async () => {
        try {
          await api.delete(`/api/admin/meeting-types/${typeId}`);
          await refreshMeetingTypes();
          message.success('已删除');
        } catch (err: any) {
          message.error(err?.response?.data?.error || '删除失败');
        }
      },
    });
  }

  async function exportWord() {
    try {
      const scope = buildScopeFromState();
      const { from, to } = scopeToFromTo(scope);
      const params: Record<string, string> = { from, to };
      if (dept) params.dept = dept;
      if (q.trim()) params.q = q.trim();
      if (typeId) params.typeId = String(typeId);

      const res = await api.get('/api/meetings/export', {
        params,
        responseType: 'blob',
      });

      const ct = String(res.headers['content-type'] || '').toLowerCase();
      if (ct.includes('application/json')) {
        const text = await (res.data as Blob).text();
        try {
          const j = JSON.parse(text) as { error?: string };
          message.error(j.error || '导出失败');
        } catch {
          message.error('导出失败');
        }
        return;
      }

      const exportVer = res.headers['x-meeting-export-version'];
      if (exportVer !== 'embedded-images-v2') {
        message.warning(
          '未检测到新版导出接口（请关闭并重新启动 backend 目录下的后端服务后再导出）。当前文件可能仍是旧逻辑。'
        );
      }

      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `meeting_ledger_${scopeToTitle(scope)}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      message.success(
        exportVer === 'embedded-images-v2'
          ? '导出成功（请打开文档并向下滚动查看「会议影像资料」中的图片）'
          : '已下载（若内容无图片，请重启后端后重试）'
      );
    } catch {
      message.error('导出失败');
    }
  }

  function openCreateModal() {
    setCreateOpen(true);
    setPhotoFileList([]);
    setSigninFileList([]);
    createForm.resetFields();
    const scope = buildScopeFromState();
    const { from } = scopeToFromTo(scope);
    createForm.setFieldsValue({
      meeting_time: dayjs(from),
      meeting_type_id: meetingTypes[0]?.id,
      meeting_signature_count: 0,
      attendance_ratio: '',
    });
  }

  async function submitCreate() {
    try {
      const values = await createForm.validateFields();
      const photos = photoFileList
        .map((f) => f.originFileObj)
        .filter(Boolean) as File[];
      const signinFile = signinFileList[0]?.originFileObj as File | undefined;

      if (!photos.length) {
        message.error('请上传会议照片（多图）');
        return;
      }
      if (!signinFile) {
        message.error('请上传签到表（PDF 或图片）');
        return;
      }

      const fd = new FormData();
      fd.append('meeting_type_id', String(values.meeting_type_id));
      fd.append('theme', String(values.theme));
      fd.append('meeting_time', dayjs(values.meeting_time).format('YYYY-MM-DD'));
      fd.append('location', String(values.location));
      fd.append('chairman', String(values.chairman));
      fd.append('agenda', String(values.agenda || ''));
      fd.append('department', String(values.department));
      fd.append('meeting_signature_count', String(values.meeting_signature_count));
      fd.append('attendance_ratio', String(values.attendance_ratio || ''));
      for (const f of photos) {
        fd.append('photos', f);
      }
      fd.append('signin_sheet', signinFile);

      await api.post('/api/meetings', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      message.success('会议已新增');
      setCreateOpen(false);
      await refreshMeetings(buildScopeFromState());
    } catch {
      // validateFields 已经给出表单提示
    }
  }

  async function openAttachments(meetingId: number) {
    setAttachModalOpen(true);
    setActiveMeetingId(meetingId);
    setAttachments({ photos: [], signinSheet: null });
    setPreviewUrlMap({});
    setAttachLoading(true);

    try {
      const res = await api.get(`/api/meetings/${meetingId}/attachments`);
      const data: MeetingAttachments = res.data;
      setAttachments(data);

      // 预取图片用于预览（不预取 PDF，改成 iframe 直接加载）
      const photos = data.photos || [];
      const urls: Record<string, string> = {};
      for (const fp of photos) {
        // eslint-disable-next-line no-await-in-loop
        const fileRes = await api.get(`/api/files/${encodeURIComponent(fp)}`, { responseType: 'blob' });
        urls[fp] = URL.createObjectURL(fileRes.data);
      }
      if (data.signinSheet) {
        // eslint-disable-next-line no-await-in-loop
        const signinRes = await api.get(`/api/files/${encodeURIComponent(data.signinSheet)}`, {
          responseType: 'blob',
        });
        urls[data.signinSheet] = URL.createObjectURL(signinRes.data);
      }
      setPreviewUrlMap(urls);
    } catch {
      message.error('附件加载失败');
    } finally {
      setAttachLoading(false);
    }
  }

  useEffect(() => {
    if (!attachModalOpen) {
      // 关闭时回收对象URL
      for (const k of Object.keys(previewUrlMap)) {
        URL.revokeObjectURL(previewUrlMap[k]);
      }
      setPreviewUrlMap({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachModalOpen]);

  const columns = useMemo(
    () => [
      { title: '会议主题', dataIndex: 'theme', key: 'theme', width: 220 },
      {
        title: '时间',
        dataIndex: 'meeting_time',
        key: 'meeting_time',
        width: 120,
        render: (v: string) => {
          const s = formatDateOnly(v);
          if (!s) return '';
          const [y, m, d] = s.split('-');
          if (!y || !m || !d) return s;
          return `${y}年${m}月${d}日`;
        },
      },
      { title: '地点', dataIndex: 'location', key: 'location', width: 160 },
      { title: '部门', dataIndex: 'department', key: 'department', width: 120 },
      { title: '主持人', dataIndex: 'chairman', key: 'chairman', width: 110 },
      { title: '类型', dataIndex: 'meeting_type_name', key: 'meeting_type_name', width: 110 },
      { title: '签到人数', dataIndex: 'meeting_signature_count', key: 'meeting_signature_count', width: 100 },
      { title: '比例', dataIndex: 'attendance_ratio', key: 'attendance_ratio', width: 100 },
      {
        title: '附件',
        key: 'attachments',
        width: 120,
        render: (_: unknown, record: MeetingItem) => (
          <Button size="small" onClick={() => openAttachments(record.id)}>
            预览
          </Button>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dateMode, selectedYear, selectedMonth, selectedQuarter, dept, q, typeId]
  );

  return (
    <div>
      <Title level={5} style={{ marginTop: 6 }}>
        会议台账
      </Title>

      {isAdmin ? (
        <Card size="small" style={{ marginBottom: 16, marginTop: 12 }} title="会议类型管理（增删）">
          <Space.Compact>
            <Input
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              placeholder="例如：培训会议/技术交流"
              style={{ width: 260 }}
            />
            <Button type="primary" onClick={addMeetingType}>
              新增
            </Button>
          </Space.Compact>

          <div style={{ marginTop: 12 }}>
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              columns={[
                { title: '类型名称', dataIndex: 'name', key: 'name' },
                { title: '排序', dataIndex: 'sort_order', key: 'sort_order', width: 80 },
                {
                  title: '操作',
                  key: 'actions',
                  width: 120,
                  render: (_: unknown, record: MeetingTypeItem) => (
                    <Space>
                      <Button danger size="small" onClick={() => deleteMeetingType(record.id)}>
                        删除
                      </Button>
                    </Space>
                  ),
                },
              ]}
              dataSource={meetingTypes}
            />
          </div>
        </Card>
      ) : null}

      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap align="center">
          <Select
            allowClear
            placeholder="部门"
            style={{ width: 160 }}
            value={dept}
            onChange={(v) => setDept(v as DeptOption | undefined)}
            options={DEPT_OPTIONS.map((d) => ({ value: d, label: d }))}
          />
          <TextInput label="关键词" value={q} onChange={setQ} placeholder="主题/地点/主持人/部门/类型" style={{ width: 320 }} />
          <Select
            allowClear
            placeholder="会议类型"
            style={{ width: 160 }}
            value={typeId}
            onChange={(v) => setTypeId(v as number | undefined)}
            options={meetingTypes.map((t) => ({ value: t.id, label: t.name }))}
          />
          <Button type="primary" onClick={() => refreshMeetings()} loading={loading}>
            查询 / 刷新
          </Button>
          <Button onClick={exportWord} disabled={!meetings.length}>
            导出WORD
          </Button>
          <Button type="primary" onClick={openCreateModal} disabled={!meetingTypes.length}>
            新增会议
          </Button>
        </Space>
      </Card>

      <Row gutter={16}>
        <Col xs={24} md={7}>
          <Card size="small" title="时间段选择">
            <Space wrap>
              {meetingYears.map((y) => (
                <Button
                  key={y}
                  type={dateMode === 'year' && selectedYear === y ? 'primary' : 'default'}
                  onClick={async () => {
                    setSelectedYear(y);
                    setDateMode('year');
                    setSelectedMonth(null);
                    setSelectedQuarter(null);
                    await refreshMeetings({ year: y, mode: 'year' });
                  }}
                >
                  {y}年
                </Button>
              ))}
            </Space>

            <div style={{ marginTop: 12 }}>
              <Space>
                <Button type={dateMode === 'month' ? 'primary' : 'default'} disabled={dateMode === 'month'} onClick={async () => {
                  const month = selectedMonth ?? dayjs().month() + 1;
                  const scope: DateScope = { year: selectedYear, mode: 'month', month };
                  setDateMode('month');
                  setSelectedMonth(month);
                  setSelectedQuarter(null);
                  await refreshMeetings(scope);
                }}>
                  按月份
                </Button>
                <Button type={dateMode === 'quarter' ? 'primary' : 'default'} disabled={dateMode === 'quarter'} onClick={async () => {
                  const now = dayjs();
                  const quarter = Math.floor(now.month() / 3) + 1;
                  const scope: DateScope = { year: selectedYear, mode: 'quarter', quarter };
                  setDateMode('quarter');
                  setSelectedQuarter(quarter);
                  setSelectedMonth(null);
                  await refreshMeetings(scope);
                }}>
                  按季度
                </Button>
              </Space>
            </div>

            {dateMode === 'month' ? (
              <div style={{ marginTop: 12 }}>
                <Space wrap>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <Button
                      key={m}
                      type={selectedMonth === m ? 'primary' : 'default'}
                      onClick={async () => {
                        const scope: DateScope = { year: selectedYear, mode: 'month', month: m };
                        setSelectedMonth(m);
                        await refreshMeetings(scope);
                      }}
                    >
                      {m}月
                    </Button>
                  ))}
                </Space>
              </div>
            ) : null}

            {dateMode === 'quarter' ? (
              <div style={{ marginTop: 12 }}>
                <Space wrap>
                  {Array.from({ length: 4 }, (_, i) => i + 1).map((q) => (
                    <Button
                      key={q}
                      type={selectedQuarter === q ? 'primary' : 'default'}
                      onClick={async () => {
                        const scope: DateScope = { year: selectedYear, mode: 'quarter', quarter: q };
                        setSelectedQuarter(q);
                        await refreshMeetings(scope);
                      }}
                    >
                      {quarterLabels[q - 1]}
                    </Button>
                  ))}
                </Space>
              </div>
            ) : null}
          </Card>
        </Col>
        <Col xs={24} md={17}>
          <Card size="small">
            <Table
              rowKey="id"
              columns={columns}
              dataSource={meetings}
              loading={loading}
              pagination={{
                pageSize: 10,
                current: tablePage,
                showSizeChanger: false,
                onChange: (p) => setTablePage(p),
              }}
              size="small"
            />
          </Card>
        </Col>
      </Row>

      <Modal
        title="新增会议"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => submitCreate()}
        okText="保存"
        destroyOnClose
        width={860}
      >
        <Form form={createForm} layout="vertical" initialValues={{ meeting_signature_count: 0 }}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item label="会议类型" name="meeting_type_id" rules={[{ required: true, message: '请选择会议类型' }]}>
                <Select
                  options={meetingTypes.map((t) => ({ value: t.id, label: t.name }))}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="会议时间" name="meeting_time" rules={[{ required: true, message: '请选择会议时间' }]}>
                <DatePicker />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label="会议主题" name="theme" rules={[{ required: true, message: '请输入会议主题' }]}>
            <Input />
          </Form.Item>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item label="地点" name="location" rules={[{ required: true, message: '请输入地点' }]}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="主持人" name="chairman" rules={[{ required: true, message: '请输入主持人' }]}>
                <Input />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label="议程" name="agenda">
            <TextArea rows={3} />
          </Form.Item>
          <Form.Item label="会议所属部门" name="department" rules={[{ required: true, message: '请选择部门' }]}>
            <Select options={DEPT_OPTIONS.map((d) => ({ value: d, label: d }))} />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                label="签到人数"
                name="meeting_signature_count"
                rules={[{ required: true, message: '请输入签到人数' }]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="参会人员比例（例如 80%）（手填）" name="attendance_ratio" rules={[{ required: true, message: '请输入比例' }]}>
                <Input placeholder="例如 80%" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label="会议照片（多图）" required>
            <Upload
              multiple
              fileList={photoFileList}
              beforeUpload={() => false}
              accept="image/*"
              maxCount={20}
              onChange={(info) => setPhotoFileList(info.fileList)}
              listType="picture"
            >
              <Button>选择照片</Button>
            </Upload>
          </Form.Item>

          <Form.Item label="签到表（PDF/图片）" required>
            <Upload
              fileList={signinFileList}
              beforeUpload={() => false}
              accept="image/*,application/pdf"
              maxCount={1}
              onChange={(info) => setSigninFileList(info.fileList)}
            >
              <Button>选择签到表</Button>
            </Upload>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="附件预览"
        open={attachModalOpen}
        onCancel={() => setAttachModalOpen(false)}
        footer={null}
        destroyOnClose
        width={980}
      >
        {attachLoading ? (
          <TextArea rows={3} value="加载中..." disabled />
        ) : (
          <div>
            {attachments.photos?.length ? (
              <>
                <Title level={5}>会议照片</Title>
                <Space wrap>
                  {attachments.photos.map((fp) => (
                    <img
                      key={fp}
                      alt={fp}
                      src={previewUrlMap[fp]}
                      style={{ width: 180, height: 120, objectFit: 'cover', border: '1px solid #eee' }}
                    />
                  ))}
                </Space>
              </>
            ) : null}

            <div style={{ marginTop: 16 }}>
              <Title level={5}>签到表</Title>
              {attachments.signinSheet ? (
                (() => {
                  const ext = fileExtLower(attachments.signinSheet || '');
                  const url = previewUrlMap[attachments.signinSheet];
                  if (ext === 'pdf') {
                    return (
                      <iframe
                        title="signinSheetPdf"
                        src={url}
                        style={{ width: '100%', height: 560, border: '1px solid #eee' }}
                      />
                    );
                  }
                  return (
                    <img
                      alt="signinSheet"
                      src={url}
                      style={{ width: '100%', maxHeight: 560, objectFit: 'contain', border: '1px solid #eee' }}
                    />
                  );
                })()
              ) : (
                <TextArea rows={3} value="无签到表" disabled />
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  placeholder,
  style,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <TextLabel text={label} />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} style={{ ...style }} />
    </div>
  );
}

function TextLabel({ text }: { text: string }) {
  return (
    <span style={{ color: '#666', fontSize: 12, whiteSpace: 'nowrap' }}>
      {text}
    </span>
  );
}

