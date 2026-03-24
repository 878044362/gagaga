import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Layout, Typography } from 'antd';

import { AuthRole, clearAuth } from '../auth/authStore';
import './portal.css';

const { Header, Content } = Layout;
const { Title, Text } = Typography;

type Props = {
  role: AuthRole;
};

function IconTrophy() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path
        d="M6 4h12v2a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V4z"
        fill="currentColor"
        fillOpacity="0.95"
      />
      <path d="M5 4H3v1a5 5 0 0 0 4 4.9V11h10v-1.1A5 5 0 0 0 21 5V4h-2" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M9 11v2a3 3 0 0 0 3 3 3 3 0 0 0 3-3v-2" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M8 20h8M12 16v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8.5" cy="14.5" r="1.2" fill="currentColor" />
      <circle cx="12" cy="14.5" r="1.2" fill="currentColor" />
      <circle cx="15.5" cy="14.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

function IconUserMgmt() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M4 20v-1a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v1"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M17 11v6M14 14h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function PortalHome({ role }: Props) {
  const navigate = useNavigate();
  const base = role === 'admin' ? '/admin' : '/employee';
  const roleLabel = role === 'admin' ? '领导端' : '员工端';

  return (
    <Layout className="portal-page">
      <Header className="portal-header">
        <div className="portal-header-left">
          <Title level={4} className="portal-header-title">
            通号分院信息管理系统
          </Title>
          <Text type="secondary">工作台 · {roleLabel}</Text>
        </div>
        <Button
          onClick={() => {
            clearAuth();
            navigate('/login');
          }}
        >
          退出登录
        </Button>
      </Header>

      <Content className="portal-content">
        <div className="portal-welcome">
          <Title level={3} style={{ marginBottom: 8 }}>
            应用入口
          </Title>
          <Text type="secondary">请选择要进入的业务模块</Text>
        </div>

        <div className="portal-grid">
          <button
            type="button"
            className="portal-card"
            onClick={() => navigate(`${base}/awards`)}
          >
            <div
              className="portal-card-icon"
              style={{ background: 'linear-gradient(135deg, #1677ff 0%, #4096ff 100%)' }}
            >
              <IconTrophy />
            </div>
            <div className="portal-card-text">
              <div className="portal-card-title">奖项模块</div>
              <div className="portal-card-desc">
                {role === 'admin'
                  ? '团体奖项、全员个人奖项与个人奖项审核'
                  : '团体奖项查看、个人奖项提交与维护（需审核）'}
              </div>
            </div>
          </button>

          <button
            type="button"
            className="portal-card"
            onClick={() => navigate(`${base}/meetings`)}
          >
            <div
              className="portal-card-icon"
              style={{ background: 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)' }}
            >
              <IconCalendar />
            </div>
            <div className="portal-card-text">
              <div className="portal-card-title">会议台账</div>
              <div className="portal-card-desc">
                会议记录、附件上传、日历与列表视图、导出报告
              </div>
            </div>
          </button>

          {role === 'admin' ? (
            <button type="button" className="portal-card" onClick={() => navigate('/admin/employees')}>
              <div
                className="portal-card-icon"
                style={{ background: 'linear-gradient(135deg, #722ed1 0%, #b37feb 100%)' }}
              >
                <IconUserMgmt />
              </div>
              <div className="portal-card-text">
                <div className="portal-card-title">员工账号管理</div>
                <div className="portal-card-desc">创建员工登录账号、查看列表与禁用账号</div>
              </div>
            </button>
          ) : null}
        </div>
      </Content>
    </Layout>
  );
}
