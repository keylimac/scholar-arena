export type Workload = 'low' | 'medium' | 'high';
export interface HealthResponse {
  service: 'scholar-api';
  status: 'ok' | 'degraded';
  database: 'connected' | 'disconnected';
}
export interface ApiError { error: { code: string; message: string } }
// Dates crossing the API boundary should be ISO 8601 strings.
export interface Course {
  id: string; semesterId: string; name: string;
  credits: number; workload: Workload;
}
