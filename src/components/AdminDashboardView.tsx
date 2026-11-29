import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import {
  ArrowLeft,
  RefreshCw,
  Search,
  Send,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  SupportTicket,
  TicketType,
  TicketStatus,
  UserStatsRecord,
  TICKET_TYPE_LABELS,
  TICKET_STATUS_LABELS,
} from '../types';

interface AdminDashboardViewProps {
  adminEmail: string;
  onBack: () => void;
  onToast: (msg: string) => void;
}

type StatusFilter = 'all' | TicketStatus;
type TypeFilter = 'all' | TicketType;

function toMillis(val: unknown): number {
  if (!val) return Date.now();
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number') return val;
  return Date.now();
}

function formatDateTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch (_) {
    return '';
  }
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  adminEmail,
  onBack,
  onToast,
}) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState<string | null>(null);

  const [userStats, setUserStats] = useState<UserStatsRecord[]>([]);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<TicketStatus>('open');
  const [draftReply, setDraftReply] = useState('');
  const [isSavingTicket, setIsSavingTicket] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Fetch anonymous user stats summary (strictly numeric counts & timestamps, zero private note text)
  const loadUserStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const snap = await getDocs(collection(db, 'user_stats'));
      const records: UserStatsRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          tasksCount: Number(data.tasksCount || 0),
          completedCount: Number(data.completedCount || 0),
          contextsCount: Number(data.contextsCount || 0),
          pagesCount: Number(data.pagesCount || 0),
          createdAtMs: toMillis(data.createdAt),
          lastActiveAtMs: toMillis(data.lastActiveAt),
        };
      });
      setUserStats(records);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'user_stats');
      setStatsError('No se pudieron cargar las métricas de actividad.');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUserStats();
  }, [loadUserStats]);

  // Live subscription to all support tickets
  useEffect(() => {
    setTicketsLoading(true);
    setTicketsError(null);

    const unsubscribe = onSnapshot(
      collection(db, 'support_tickets'),
      (snap) => {
        const items: SupportTicket[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            authorUid: String(data.authorUid || ''),
            authorEmail: String(data.authorEmail || ''),
            authorName: String(data.authorName || ''),
            type: (['bug', 'question', 'suggestion'].includes(data.type)
              ? data.type
              : 'question') as TicketType,
            subject: String(data.subject || ''),
            message: String(data.message || ''),
            status: (['open', 'in_progress', 'resolved'].includes(data.status)
              ? data.status
              : 'open') as TicketStatus,
            adminReply: String(data.adminReply || ''),
            appContext: String(data.appContext || ''),
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        });
        items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setTickets(items);
        setTicketsLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'support_tickets');
        setTicketsError('No se pudieron cargar los tickets de soporte.');
        setTicketsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tickets.filter((tk) => {
      if (statusFilter !== 'all' && tk.status !== statusFilter) return false;
      if (typeFilter !== 'all' && tk.type !== typeFilter) return false;
      if (!q) return true;
      return (
        tk.subject.toLowerCase().includes(q) ||
        tk.message.toLowerCase().includes(q) ||
        tk.authorEmail.toLowerCase().includes(q) ||
        tk.authorName.toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, typeFilter, searchTerm]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) || filteredTickets[0] || null,
    [tickets, selectedTicketId, filteredTickets]
  );

  // Sync draft editor when selected ticket changes
  useEffect(() => {
    if (selectedTicket) {
      setDraftStatus(selectedTicket.status);
      setDraftReply(selectedTicket.adminReply);
      setConfirmDeleteId(null);
    }
  }, [selectedTicket?.id, selectedTicket?.status, selectedTicket?.adminReply]);

  // Aggregate KPI metrics
  const kpis = useMemo(() => {
    const now = Date.now();
    const dayMs = 864e5;
    const active7d = userStats.filter((u) => now - u.lastActiveAtMs <= 7 * dayMs).length;
    const active30d = userStats.filter((u) => now - u.lastActiveAtMs <= 30 * dayMs).length;
    const totalTasks = userStats.reduce((sum, u) => sum + u.tasksCount, 0);
    const totalCompleted = userStats.reduce((sum, u) => sum + u.completedCount, 0);
    const totalContexts = userStats.reduce((sum, u) => sum + u.contextsCount, 0);
    const totalPages = userStats.reduce((sum, u) => sum + u.pagesCount, 0);

    const openCount = tickets.filter((t) => t.status === 'open').length;
    const inProgressCount = tickets.filter((t) => t.status === 'in_progress').length;
    const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;

    return {
      totalUsers: userStats.length,
      active7d,
      active30d,
      totalTasks,
      totalCompleted,
      totalContexts,
      totalPages,
      openCount,
      inProgressCount,
      resolvedCount,
    };
  }, [userStats, tickets]);

  const handleSaveTicketUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;

    const cleanReply = draftReply.trim().slice(0, 2000);
    setIsSavingTicket(true);

    try {
      await updateDoc(doc(db, 'support_tickets', selectedTicket.id), {
        status: draftStatus,
        adminReply: cleanReply,
        updatedAt: serverTimestamp(),
      });
      onToast('Ticket actualizado correctamente.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${selectedTicket.id}`);
      onToast('Error al guardar cambios del ticket.');
    } finally {
      setIsSavingTicket(false);
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    try {
      await deleteDoc(doc(db, 'support_tickets', ticketId));
      setConfirmDeleteId(null);
      if (selectedTicketId === ticketId) {
        setSelectedTicketId(null);
      }
      onToast('Ticket eliminado.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `support_tickets/${ticketId}`);
      onToast('No se pudo eliminar el ticket.');
    }
  };

  const renderStatusIcon = (status: TicketStatus) => {
    if (status === 'resolved') return <CheckCircle2 size={12} />;
    if (status === 'in_progress') return <Clock size={12} />;
    return <AlertCircle size={12} />;
  };

  return (
    <div className="admin-view">
      <div className="admin-topbar">
        <div className="admin-topbar-title">
          <span className="admin-kicker">ADMINISTRACIÓN · {adminEmail}</span>
          <h2 className="admin-heading">Panel de soporte y actividad</h2>
        </div>

        <div className="admin-topbar-actions">
          <button
            type="button"
            className="opt"
            onClick={loadUserStats}
            disabled={statsLoading}
            title="Actualizar métricas"
          >
            <RefreshCw size={12} />
            <span>ACTUALIZAR</span>
          </button>
          <button type="button" className="opt" onClick={onBack}>
            <ArrowLeft size={12} />
            <span>VOLVER</span>
          </button>
        </div>
      </div>

      {/* 4-column flat KPI strip */}
      {statsError ? (
        <div className="warn" style={{ marginBottom: '20px' }}>
          <p>{statsError}</p>
          <button type="button" className="opt" onClick={loadUserStats}>
            REINTENTAR
          </button>
        </div>
      ) : (
        <section className="admin-kpi-grid" aria-label="Métricas generales">
          <div className="admin-kpi-cell">
            <span className="admin-kpi-label">USUARIOS REGISTRADOS</span>
            <span className="admin-kpi-value">
              {statsLoading ? '—' : kpis.totalUsers}
            </span>
            <span className="admin-kpi-sub">Con actividad registrada</span>
          </div>

          <div className="admin-kpi-cell">
            <span className="admin-kpi-label">ACTIVOS RECIENTES</span>
            <span className="admin-kpi-value">
              {statsLoading ? '—' : kpis.active7d}
            </span>
            <span className="admin-kpi-sub">
              7 días · 30 días: {statsLoading ? '—' : kpis.active30d}
            </span>
          </div>

          <div className="admin-kpi-cell">
            <span className="admin-kpi-label">TICKETS DE SOPORTE</span>
            <span className="admin-kpi-value">
              {ticketsLoading ? '—' : kpis.openCount + kpis.inProgressCount}
            </span>
            <span className="admin-kpi-sub">
              {kpis.openCount} abiertos · {kpis.inProgressCount} revisión · {kpis.resolvedCount} resueltos
            </span>
          </div>

          <div className="admin-kpi-cell">
            <span className="admin-kpi-label">ACTIVIDAD AGREGADA</span>
            <span className="admin-kpi-value">
              {statsLoading ? '—' : kpis.totalTasks}
            </span>
            <span className="admin-kpi-sub">
              {kpis.totalContexts} contextos · {kpis.totalPages} págs · {kpis.totalCompleted} hechas
            </span>
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="admin-filters">
        <div className="admin-status-tabs" role="tablist" aria-label="Filtrar por estado">
          {([
            ['all', `Todos (${tickets.length})`],
            ['open', `Abiertos (${kpis.openCount})`],
            ['in_progress', `En revisión (${kpis.inProgressCount})`],
            ['resolved', `Resueltos (${kpis.resolvedCount})`],
          ] as [StatusFilter, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={`admin-filter-btn ${statusFilter === key ? 'on' : ''}`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="admin-filter-controls">
          <select
            className="admin-type-select"
            aria-label="Filtrar por tipo"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
          >
            <option value="all">Todos los tipos</option>
            <option value="bug">Error / Problema</option>
            <option value="question">Consulta</option>
            <option value="suggestion">Sugerencia</option>
          </select>

          <div className="admin-search-box">
            <Search size={13} />
            <input
              type="text"
              placeholder="Buscar asunto, correo o texto…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Main Ticket Inbox & Detail Split */}
      {ticketsLoading ? (
        <div className="support-skeleton-list" aria-busy="true">
          <div className="support-skeleton-row" />
          <div className="support-skeleton-row" />
          <div className="support-skeleton-row" />
        </div>
      ) : ticketsError ? (
        <div className="warn">
          <p>{ticketsError}</p>
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="blank">
          <p>
            {tickets.length === 0
              ? 'Aún no hay tickets enviados por los usuarios.'
              : 'Ningún ticket coincide con los filtros actuales.'}
          </p>
        </div>
      ) : (
        <div className="admin-workspace">
          <ul className="admin-ticket-list" aria-label="Bandeja de tickets">
            {filteredTickets.map((tk) => {
              const isSelected = selectedTicket?.id === tk.id;
              return (
                <li key={tk.id}>
                  <button
                    type="button"
                    className={`admin-ticket-row ${isSelected ? 'on' : ''}`}
                    onClick={() => setSelectedTicketId(tk.id)}
                  >
                    <div className="admin-ticket-row-top">
                      <span className="admin-ticket-subject">{tk.subject}</span>
                      <span className={`ticket-status status-${tk.status}`}>
                        {renderStatusIcon(tk.status)}
                        <span>{TICKET_STATUS_LABELS[tk.status]}</span>
                      </span>
                    </div>
                    <div className="admin-ticket-row-meta">
                      <span>{TICKET_TYPE_LABELS[tk.type]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tk.authorEmail}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTime(tk.updatedAtMs)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {selectedTicket && (
            <form className="admin-ticket-detail" onSubmit={handleSaveTicketUpdate}>
              <div className="admin-detail-header">
                <div>
                  <span className="admin-kicker">
                    {TICKET_TYPE_LABELS[selectedTicket.type].toUpperCase()} · {formatDateTime(selectedTicket.createdAtMs)}
                  </span>
                  <h3 className="admin-detail-subject">{selectedTicket.subject}</h3>
                  <p className="admin-detail-author">
                    {selectedTicket.authorName} · {selectedTicket.authorEmail}
                    {selectedTicket.appContext ? ` · ${selectedTicket.appContext}` : ''}
                  </p>
                </div>

                {confirmDeleteId === selectedTicket.id ? (
                  <div className="admin-delete-confirm">
                    <button
                      type="button"
                      className="opt bad"
                      onClick={() => handleDeleteTicket(selectedTicket.id)}
                    >
                      CONFIRMAR BORRADO
                    </button>
                    <button
                      type="button"
                      className="opt"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      NO
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="a"
                    title="Eliminar ticket"
                    aria-label="Eliminar ticket"
                    onClick={() => setConfirmDeleteId(selectedTicket.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              <div className="admin-detail-message">
                {selectedTicket.message}
              </div>

              <div className="admin-detail-controls">
                <div className="support-field">
                  <label className="settings-card-label">ESTADO</label>
                  <div className="support-type-bar" role="group" aria-label="Estado del ticket">
                    {(['open', 'in_progress', 'resolved'] as TicketStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`support-type-btn ${draftStatus === st ? 'on' : ''}`}
                        onClick={() => setDraftStatus(st)}
                      >
                        {TICKET_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="support-field">
                  <div className="support-field-head">
                    <label htmlFor="admin-reply-input" className="settings-card-label" style={{ marginBottom: 0 }}>
                      RESPUESTA AL USUARIO
                    </label>
                    <span className="support-counter">{draftReply.trim().length} / 2000</span>
                  </div>
                  <textarea
                    id="admin-reply-input"
                    className="support-textarea"
                    rows={4}
                    maxLength={2000}
                    placeholder="Escribe una respuesta visible en «Mis tickets» para este usuario…"
                    value={draftReply}
                    onChange={(e) => setDraftReply(e.target.value)}
                  />
                </div>

                <div className="admin-detail-foot">
                  <button
                    type="submit"
                    className="opt save"
                    disabled={isSavingTicket}
                  >
                    <Send size={12} />
                    <span>{isSavingTicket ? 'GUARDANDO…' : 'GUARDAR CAMBIOS'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
