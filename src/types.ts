export const LS_KEY = 'bitacora.v2';
export const PALETTE = ['#C25A35', '#8E9B55', '#C29535', '#6D8FA6', '#B3779B', '#A08258'];
export const SLOTS = ['hoy', 'manana', 'despues'] as const;
export type SlotType = (typeof SLOTS)[number];
export const SLOT_LBL: Record<SlotType, string> = {
  hoy: 'HOY',
  manana: 'MAÑANA',
  despues: 'ALGÚN DÍA',
};

export interface FichaItem {
  id: string;
  name: string;
  createdAt: number;
}

export interface GroupItem {
  id: string;
  name: string;
  fichas?: FichaItem[];
}

export interface ContextItem {
  id: string;
  name: string;
  color: string;
  groups: GroupItem[];
}

export interface TaskItem {
  id: string;
  text: string;
  note: string;
  ctx: string | null;
  groupId?: string | null;
  slot: SlotType;
  urgent: boolean;
  done: boolean;
  doneAt: string | null;
  stale: boolean;
}

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  ctx: string | null;
  group: string | null;
  cardId?: string | null;
  mono: boolean;
  pin: boolean;
  up: number;
}

export interface PageItem {
  id: string;
  title: string;
  content: string;
  ctx: string;
  groupId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface TrashItem {
  id: string;
  type: 'task' | 'page';
  deletedAt: number;
  reason?: 'user_deleted' | 'completed_auto';
  task?: TaskItem;
  page?: PageItem;
}

export interface BitacoraState {
  v: 2;
  day: string;
  focus: string | null;
  stamp: string | null;
  log: Record<string, number>;
  ctx: ContextItem[];
  tasks: TaskItem[];
  notes: NoteItem[];
  pages: PageItem[];
  trash: TrashItem[];
  updatedAt?: number;
}

export interface PendingSyncData {
  state: BitacoraState;
  lastSyncedAt: number;
}

export const getPendingKey = (userUid: string) => `bitacora.pending.${userUid}`;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const pad = (n: number | string) => String(n).padStart(2, '0');

export function dstr(d = new Date()): string {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function dshift(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return dstr(new Date(y, m - 1, d + n));
}

export function diffDays(fromIso: string, toIso: string): number {
  try {
    const [y1, m1, d1] = fromIso.split('-').map(Number);
    const [y2, m2, d2] = toIso.split('-').map(Number);
    if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
    const t1 = Date.UTC(y1, m1 - 1, d1);
    const t2 = Date.UTC(y2, m2 - 1, d2);
    return Math.floor((t2 - t1) / 864e5);
  } catch (_) {
    return 0;
  }
}

export function isoWeek(d = new Date()): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dn = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dn);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 864e5 + 1) / 7);
}

export function dayOfYear(d = new Date()): number {
  return Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 1).getTime()) / 864e5) + 1;
}

export function fmtUp(ts: number): string {
  const d = new Date(ts);
  const ds = dstr(d);
  const now = new Date();
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  const hm = d.toTimeString().slice(0, 5);
  if (ds === dstr(now)) return 'HOY ' + hm;
  if (ds === dstr(y)) return 'AYER ' + hm;
  return ds.slice(8, 10) + '/' + ds.slice(5, 7) + ' ' + hm;
}

export function seed(): BitacoraState {
  const today = dstr();
  return {
    v: 2,
    day: today,
    focus: null,
    stamp: null,
    log: {},
    ctx: [
      { id: 'c-personal', name: 'Personal', color: PALETTE[0], groups: [] },
      { id: 'c-trabajo', name: 'Trabajo', color: PALETTE[1], groups: [] },
    ],
    tasks: [],
    notes: [],
    pages: [],
    trash: [],
  };
}

export function normalize(d: any): BitacoraState {
  const base = seed();
  const today = dstr();
  const now = Date.now();
  const maxTrashAgeMs = 15 * 864e5; // 15 days retention

  const st: BitacoraState = {
    v: 2,
    day: d?.day || today,
    focus: d?.focus || null,
    stamp: d?.stamp || null,
    log: d?.log && typeof d.log === 'object' ? d.log : {},
    ctx: (Array.isArray(d?.ctx) && d.ctx.length ? d.ctx : base.ctx).map((c: any, i: number) => ({
      id: c.id || uid(),
      name: c.name || 'Contexto',
      color: c.color || PALETTE[i % PALETTE.length],
      groups: Array.isArray(c.groups)
        ? c.groups.map((g: any) => ({
            id: g.id || uid(),
            name: String(g.name || 'Grupo').slice(0, 24),
            fichas: Array.isArray(g.fichas)
              ? g.fichas.map((f: any) => ({
                  id: f.id || uid(),
                  name: String(f.name || 'Ficha').slice(0, 40),
                  createdAt: typeof f.createdAt === 'number' ? f.createdAt : Date.now(),
                }))
              : [],
          }))
        : [],
    })),
    tasks: [],
    notes: [],
    pages: [],
    trash: [],
    updatedAt: typeof d?.updatedAt === 'number' ? d.updatedAt : Date.now(),
  };

  const ids = new Set(st.ctx.map((c) => c.id));

  // Parse existing trash, filtering out items expired > 15 days
  const existingTrash: TrashItem[] = (Array.isArray(d?.trash) ? d.trash : [])
    .filter((it: any) => {
      const delAt = typeof it?.deletedAt === 'number' ? it.deletedAt : now;
      return now - delAt <= maxTrashAgeMs;
    })
    .map((it: any) => {
      const isPage = it.type === 'page';
      const trItem: TrashItem = {
        id: it.id || uid(),
        type: isPage ? ('page' as const) : ('task' as const),
        deletedAt: typeof it.deletedAt === 'number' ? it.deletedAt : now,
        reason: it.reason === 'completed_auto' ? ('completed_auto' as const) : ('user_deleted' as const),
      };
      if (isPage && it.page) {
        trItem.page = {
          id: it.page.id || uid(),
          title: String(it.page.title || 'Sin título').slice(0, 150),
          content: String(it.page.content || ''),
          ctx: it.page.ctx || (st.ctx[0]?.id || 'c-personal'),
          groupId: typeof it.page.groupId === 'string' ? it.page.groupId : null,
          createdAt: typeof it.page.createdAt === 'number' ? it.page.createdAt : now,
          updatedAt: typeof it.page.updatedAt === 'number' ? it.page.updatedAt : now,
        };
      } else if (!isPage && it.task) {
        trItem.task = {
          id: it.task.id || uid(),
          text: String(it.task.text || '').slice(0, 200),
          note: String(it.task.note || '').slice(0, 2000),
          ctx: it.task.ctx || null,
          groupId: typeof it.task.groupId === 'string' ? it.task.groupId : null,
          slot: SLOTS.includes(it.task.slot) ? it.task.slot : 'despues',
          urgent: !!it.task.urgent,
          done: !!it.task.done,
          doneAt: it.task.doneAt || null,
          stale: !!it.task.stale,
        };
      }
      return trItem;
    });

  const rawTasks = (Array.isArray(d?.tasks) ? d.tasks : []).map((t: any) => {
    const isDone = !!t.done;
    return {
      id: t.id || uid(),
      text: String(t.text || '').slice(0, 200),
      note: String(t.note || '').slice(0, 2000),
      ctx: t.ctx && ids.has(t.ctx) ? t.ctx : null,
      groupId: typeof t.groupId === 'string' ? t.groupId : null,
      slot: SLOTS.includes(t.slot) ? t.slot : 'despues',
      urgent: !!t.urgent,
      done: isDone,
      doneAt: isDone ? (t.doneAt || today) : null,
      stale: !!t.stale,
    };
  });

  const activeTasks: TaskItem[] = [];
  const autoArchivedTrash: TrashItem[] = [];

  for (const t of rawTasks) {
    if (t.done && t.doneAt && diffDays(t.doneAt, today) >= 3) {
      autoArchivedTrash.push({
        id: uid(),
        type: 'task',
        deletedAt: now,
        reason: 'completed_auto',
        task: t,
      });
    } else {
      activeTasks.push(t);
    }
  }

  st.tasks = activeTasks;
  st.trash = [...existingTrash, ...autoArchivedTrash];

  st.notes = (Array.isArray(d?.notes) ? d.notes : []).map((n: any) => {
    let ctx: string | null = null;
    let grp: string | null = null;
    let cardId: string | null = null;
    if (n.ctx && ids.has(n.ctx)) {
      ctx = n.ctx;
      const c = st.ctx.find((x) => x.id === ctx);
      const g = n.group && c?.groups.find((x) => x.id === n.group);
      grp = g ? g.id : null;
      if (grp && g && n.cardId) {
        const f = g.fichas?.find((x: any) => x.id === n.cardId);
        cardId = f ? f.id : null;
      }
    }
    return {
      id: n.id || uid(),
      title: String(n.title || '').slice(0, 120),
      body: String(n.body || ''),
      ctx,
      group: grp,
      cardId,
      mono: !!n.mono,
      pin: !!n.pin,
      up: n.up || Date.now(),
    };
  });

  st.pages = (Array.isArray(d?.pages) ? d.pages : []).map((p: any) => {
    let ctx = p.ctx && ids.has(p.ctx) ? p.ctx : (st.ctx[0]?.id || 'c-personal');
    let grp: string | null = null;
    if (p.groupId && typeof p.groupId === 'string') {
      const c = st.ctx.find((x) => x.id === ctx);
      const g = c?.groups?.find((x) => x.id === p.groupId);
      grp = g ? g.id : null;
    }
    return {
      id: p.id || uid(),
      title: String(p.title || 'Sin título').slice(0, 150),
      content: String(p.content || ''),
      ctx,
      groupId: grp,
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
      updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
    };
  });

  return st;
}

export const ADMIN_EMAIL = 'fedeolivera93@gmail.com';

export function isAdminUser(
  user: { email?: string | null; emailVerified?: boolean | null } | null | undefined
): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === ADMIN_EMAIL;
}

export type TicketType = 'bug' | 'question' | 'suggestion';
export type TicketStatus = 'open' | 'in_progress' | 'resolved';

export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  bug: 'Error / Problema',
  question: 'Consulta',
  suggestion: 'Sugerencia',
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Abierto',
  in_progress: 'En revisión',
  resolved: 'Resuelto',
};

export interface SupportTicket {
  id: string;
  authorUid: string;
  authorEmail: string;
  authorName: string;
  type: TicketType;
  subject: string;
  message: string;
  status: TicketStatus;
  adminReply: string;
  appContext: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserStatsRecord {
  uid: string;
  tasksCount: number;
  completedCount: number;
  contextsCount: number;
  pagesCount: number;
  createdAtMs: number;
  lastActiveAtMs: number;
}

