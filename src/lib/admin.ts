import { supabase } from '@/lib/supabase';

// Admin dashboard data. Every function here is checked on the server (is_admin), so the screen
// being reachable by a normal account would only show "Not allowed".

export type AdminOverview = {
  open_reports: number;
  people_to_review: number;
  active_suspensions: number;
  rooms_to_review: number;
  reports_7d: number;
  new_users_7d: number;
};

export type QueueItem = {
  user_id: string;
  display_name: string;
  level: string | null;
  report_count: number;
  reporter_count: number;
  reasons: string[];
  last_report_at: string;
  suspended_until: string | null;
  suspension_reason: string | null;
};

export type AdminReport = {
  id: string;
  reason: string;
  details: string | null;
  created_at: string;
  reviewed_at: string | null;
  outcome: string | null;
  reporter_id: string | null;
  reporter_name: string;
  reporter_total: number;
  where: string;
  call_minutes: number | null;
};

export type AdminUser = {
  user_id: string;
  display_name: string | null;
  level: string | null;
  gender: string | null;
  women_only: boolean | null;
  email: string | null;
  joined_at: string;
  last_seen_at: string | null;
  is_admin: boolean;
  calls: number;
  thumbs_up: number;
  thumbs_down: number;
  blocked_by: number;
  reports_made: number;
  suspended_until: string | null;
  suspension_reason: string | null;
  reports: AdminReport[];
  history: { action: string; note: string | null; created_at: string; admin_name: string }[];
};

export type SearchResult = {
  user_id: string;
  display_name: string;
  level: string;
  email: string;
  open_reports: number;
  suspended_until: string | null;
};

export type SuspendedUser = {
  user_id: string;
  display_name: string;
  suspended_until: string;
  reason: string;
  automatic: boolean;
  since: string;
  report_count: number;
};

export type ReportedRoom = {
  room_id: string;
  name: string;
  description: string | null;
  level: string;
  host_id: string | null;
  host_name: string;
  hidden: boolean;
  ended: boolean;
  created_at: string;
  report_count: number;
  reasons: string[];
  reviewed: boolean;
};

export type LogEntry = {
  created_at: string;
  admin_name: string;
  action: string;
  target_user: string | null;
  target_name: string | null;
  room_name: string | null;
  note: string | null;
};

export type Decision = 'dismiss' | 'warn' | 'suspend' | 'ban' | 'unsuspend';

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.message.includes('NOT_ADMIN')) throw new Error('Only admins can open this.');
    throw new Error(error.message || 'Something went wrong. Please try again.');
  }
  return data as T;
}

/** True if the signed-in account is an admin. Never throws. */
export async function amIAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin');
  return !error && data === true;
}

export async function getOverview(): Promise<AdminOverview | null> {
  const rows = await call<AdminOverview[]>('admin_overview');
  return rows[0] ?? null;
}

export const getReportQueue = (status: 'open' | 'done') =>
  call<QueueItem[]>('admin_report_queue', { p_status: status });
export const getAdminUser = (userId: string) => call<AdminUser>('admin_user', { p_user: userId });
export const searchUsers = (query: string) => call<SearchResult[]>('admin_search_users', { p_query: query });
export const getSuspensions = () => call<SuspendedUser[]>('admin_suspensions');
export const getReportedRooms = () => call<ReportedRoom[]>('admin_rooms');
export const getAdminLog = () => call<LogEntry[]>('admin_log');

export function decide(userId: string, action: Decision, options: { days?: number; note?: string; lift?: boolean } = {}) {
  return call<void>('admin_decide', {
    p_user: userId,
    p_action: action,
    p_days: options.days ?? null,
    p_note: options.note ?? null,
    p_lift: options.lift ?? false,
  });
}

export const dismissReport = (reportId: string) => call<void>('admin_dismiss_report', { p_report: reportId });
export const roomAction = (roomId: string, action: 'restore' | 'close', note?: string) =>
  call<string>('admin_room_action', { p_room: roomId, p_action: action, p_note: note ?? null });

export const REASON_LABELS: Record<string, string> = {
  abusive: 'Abusive',
  sexual: 'Sexual',
  hate: 'Hate',
  spam: 'Spam/scam',
  underage: 'Under 18',
  fake_profile: 'Fake profile',
  other: 'Other',
};

/** Serious reasons are shown in red so they get looked at first. */
export const SERIOUS_REASONS = new Set(['underage', 'sexual', 'hate']);

export const ACTION_LABELS: Record<string, string> = {
  dismiss: 'Dismissed reports',
  dismiss_one: 'Dismissed one report',
  warn: 'Sent a warning',
  ban: 'Banned',
  unsuspend: 'Lifted suspension',
  room_restore: 'Restored room',
  room_close: 'Closed room',
};

export function actionLabel(action: string): string {
  const days = action.match(/^suspend_(\d+)d$/);
  if (days) return `Suspended ${days[1]} day${days[1] === '1' ? '' : 's'}`;
  return ACTION_LABELS[action] ?? action;
}

/** "3 Jan 2027", or "Permanent" for bans (stored as 2099). */
export function formatUntil(iso: string): string {
  const date = new Date(iso);
  if (date.getUTCFullYear() >= 2099) return 'Permanent';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
