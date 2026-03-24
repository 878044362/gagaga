import React from 'react';
import { Navigate } from 'react-router-dom';

import { AuthRole, getAuthRole, getAuthToken, clearAuth } from '../auth/authStore';

type Props = {
  role: AuthRole;
  children: React.ReactNode;
};

export function RequireRole({ role, children }: Props) {
  const token = getAuthToken();
  const currentRole = getAuthRole();

  if (!token) return <Navigate to="/login" replace />;
  if (currentRole !== role) {
    // token/role 不匹配，清理掉让用户重新登录
    clearAuth();
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

