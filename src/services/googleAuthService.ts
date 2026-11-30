import { apiBaseUrl } from '../config/api';
import { apiFetch } from './apiClient';
import { AuthApiError, type TokenResponse } from './authService';

type GoogleLoginProblem = {
  message?: string;
  code?: string;
  details?: Record<string, unknown>;
  fieldErrors?: Array<{ field: string; message: string }>;
};

export async function googleLogin(idToken: string): Promise<TokenResponse> {
  const response = await apiFetch(`${apiBaseUrl}/api/v1/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as GoogleLoginProblem;
    const fieldMessage = problem.fieldErrors?.map((error) => `${error.field}: ${error.message}`).join(', ');
    throw new AuthApiError(fieldMessage || problem.message || `Request failed (${response.status})`,
      response.status, problem.code, problem.details);
  }

  return response.json() as Promise<TokenResponse>;
}
