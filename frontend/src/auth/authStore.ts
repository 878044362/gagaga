export type AuthRole = 'admin' | 'employee';

const TOKEN_KEY = 'awards_auth_token';
const ROLE_KEY = 'awards_auth_role';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getAuthRole(): AuthRole | null {
  const v = localStorage.getItem(ROLE_KEY);
  if (v === 'admin' || v === 'employee') return v;
  return null;
}

export function setAuth(token: string, role: AuthRole) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(ROLE_KEY, role);
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ROLE_KEY);
}

