import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tabs, Form, Input, Button, Card, message, Typography } from 'antd';

import { api } from '../api/client';
import { setAuth } from '../auth/authStore';

const { Title } = Typography;

type LoginPayload = { username: string; password: string };

export default function LoginPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  async function doAdminLogin(payload: LoginPayload) {
    const res = await api.post('/api/admin/login', payload);
    return res.data as { token: string };
  }

  async function doEmployeeLogin(payload: { username: string; password: string }) {
    const res = await api.post('/api/employee/login', payload);
    return res.data as { token: string };
  }

  return (
    <div style={{ maxWidth: 420, margin: '80px auto' }}>
      <Card>
        <Title level={3} style={{ marginTop: 0 }}>
          通号分院信息管理系统
        </Title>
        <Tabs
          defaultActiveKey="employee"
          items={[
            {
              key: 'admin',
              label: '领导登录',
              children: (
                <Form
                  layout="vertical"
                  onFinish={async (values: LoginPayload) => {
                    try {
                      setLoading(true);
                      const data = await doAdminLogin(values);
                      setAuth(data.token, 'admin');
                      message.success('登录成功');
                      navigate('/admin');
                    } catch (err: any) {
                      message.error(err?.response?.data?.error || '登录失败');
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  <Form.Item
                    name="username"
                    label="账号"
                    rules={[{ required: true, message: '请输入账号' }]}
                  >
                    <Input autoComplete="username" />
                  </Form.Item>
                  <Form.Item
                    name="password"
                    label="密码"
                    rules={[{ required: true, message: '请输入密码' }]}
                  >
                    <Input.Password autoComplete="current-password" />
                  </Form.Item>
                  <Form.Item>
                    <Button type="primary" htmlType="submit" loading={loading} block>
                      登录
                    </Button>
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'employee',
              label: '员工登录',
              children: (
                <Form
                  layout="vertical"
                  onFinish={async (values: LoginPayload) => {
                    try {
                      setLoading(true);
                      const data = await doEmployeeLogin(values);
                      setAuth(data.token, 'employee');
                      message.success('登录成功');
                      navigate('/employee');
                    } catch (err: any) {
                      message.error(err?.response?.data?.error || '登录失败');
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  <Form.Item
                    name="username"
                    label="员工姓名/用户名"
                    rules={[{ required: true, message: '请输入员工姓名/用户名' }]}
                  >
                    <Input autoComplete="username" />
                  </Form.Item>
                  <Form.Item
                    name="password"
                    label="密码"
                    rules={[{ required: true, message: '请输入密码' }]}
                  >
                    <Input.Password autoComplete="current-password" />
                  </Form.Item>
                  <Form.Item>
                    <Button type="primary" htmlType="submit" loading={loading} block>
                      登录
                    </Button>
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

