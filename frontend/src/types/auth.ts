export interface AuthResponse {
  accessToken: string;
}

/** Đăng ký không cấp token: tài khoản mới chờ admin duyệt. */
export interface RegisterResponse {
  pending: boolean;
}
 
export interface ApiErrorBody {
  error: string;
}
 
export interface RegisterPayload {
  email: string;
  password: string;
  name: string;
}
 
export interface LoginPayload {
  email: string;
  password: string;
}
 
export interface AuthUser {
  id?: string;
  email: string;
  name?: string;
  role?: string;
}