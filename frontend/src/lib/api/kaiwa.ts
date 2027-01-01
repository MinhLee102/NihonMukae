import { apiClient } from '@/lib/api/client';
import type { ApiResponse } from '@/lib/api/dictionary';

export interface KaiwaSessionDto {
  id: string;
  /** Mã do trình duyệt sinh. Buổi lưu từ trước không có. */
  clientSessionId?: string | null;
  level: number;
  topic: string;
  summary: string;
  turns: number;
  startedAt: string;
  endedAt: string;
}

export async function listKaiwaSessions() {
  const { data } = await apiClient.get<ApiResponse<KaiwaSessionDto[]>>('/kaiwa/sessions');
  return data.data;
}

export interface KaiwaEvent {
  kind: 'error' | 'struggle' | 'goal_done';
  payload: Record<string, string | number>;
}

export interface SaveKaiwaSession {
  clientSessionId: string;
  level: number;
  topic: string;
  summary: string;
  turns: number;
  startedAt: string;
  endedAt: string;
  /** Từ đây trở xuống: server chỉ lưu của ADMIN đã bật đồng ý kaiwa_events */
  scenarioId?: string;
  register?: string;
  stats?: Record<string, number>;
  events?: KaiwaEvent[];
}

export async function saveKaiwaSession(input: SaveKaiwaSession) {
  const { data } = await apiClient.post<ApiResponse<KaiwaSessionDto>>('/kaiwa/sessions', input);
  return data.data;
}

export async function deleteKaiwaSession(id: string) {
  await apiClient.delete(`/kaiwa/sessions/${id}`);
}
