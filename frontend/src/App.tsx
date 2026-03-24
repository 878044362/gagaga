import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { RequireRole } from './components/RequireRole';
import LoginPage from './pages/LoginPage';
import AdminPage from './pages/AdminPage';
import EmployeePage from './pages/EmployeePage';
import PortalHome from './pages/PortalHome';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/admin"
        element={
          <RequireRole role="admin">
            <PortalHome role="admin" />
          </RequireRole>
        }
      />
      <Route
        path="/admin/awards"
        element={
          <RequireRole role="admin">
            <AdminPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/meetings"
        element={
          <RequireRole role="admin">
            <AdminPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/employees"
        element={
          <RequireRole role="admin">
            <AdminPage />
          </RequireRole>
        }
      />
      <Route
        path="/employee"
        element={
          <RequireRole role="employee">
            <PortalHome role="employee" />
          </RequireRole>
        }
      />
      <Route
        path="/employee/awards"
        element={
          <RequireRole role="employee">
            <EmployeePage />
          </RequireRole>
        }
      />
      <Route
        path="/employee/meetings"
        element={
          <RequireRole role="employee">
            <EmployeePage />
          </RequireRole>
        }
      />
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

