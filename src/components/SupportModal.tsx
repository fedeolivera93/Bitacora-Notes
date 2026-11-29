import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { X, Send, MessageSquare, Cloud, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  SupportTicket,
  TicketType,
  TicketStatus,
  TICKET_TYPE_LABELS,
  TICKET_STATUS_LABELS,
} from '../types';

interface SupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  currentView: string;
  onLoginClick: () => void;
  onToast: (msg: string) => void;
}

type SupportTab = 'new' | 'mine';

function toMillis(val: unknown): number {
  if (!val) return Date.now();
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number') return val;
  return Date.now();
}

function formatTicketDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch (_) {
    return '';
  }
}

export const SupportModal: React.FC<SupportModalProps> = ({
  isOpen,
  onClose,
  user,
  currentView,
  onLoginClick,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<SupportTab>('new');
  const [type, setType] = useState<TicketType>('question');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const isVerifiedUser = Boolean(user && user.emailVerified && user.email);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Live subscription to the authenticated user's own tickets
  useEffect(() => {
    if (!isOpen || !isVerifiedUser || !user) {
      setTickets([]);
      setTicketsLoading(false);
      setTicketsError(null);
      return;
    }

    setTicketsLoading(true);
    setTicketsError(null);

    const q = query(
      collection(db, 'support_tickets'),
      where('authorUid', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      q,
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
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTickets(items);
        setTicketsLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'support_tickets');
        setTicketsError('No se pudieron cargar tus tickets en este momento.');
        setTicketsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isOpen, isVerifiedUser, user]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isVerifiedUser || !user.email) return;

    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    if (cleanSubject.length < 3 || cleanSubject.length > 120) {
      setFormError('Escribe un asunto breve de entre 3 y 120 caracteres.');
      return;
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
      setFormError('Describe tu consulta o problema con al menos 10 caracteres (máx. 2000).');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    const ticketId = `t_${user.uid.slice(0, 8)}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const viewportKind = window.innerWidth <= 880 ? 'mobile' : 'desktop';
    const appContext = `${currentView.slice(0, 40)} · ${viewportKind}`.slice(0, 120);
    const authorName = (user.displayName || user.email.split('@')[0] || 'Usuario').slice(0, 80);

    try {
      await setDoc(doc(db, 'support_tickets', ticketId), {
        authorUid: user.uid,
        authorEmail: user.email.slice(0, 160),
        authorName,
        type,
        subject: cleanSubject,
        message: cleanMessage,
        status: 'open',
        adminReply: '',
        appContext,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubject('');
      setMessage('');
      setType('question');
      setActiveTab('mine');
      setExpandedId(ticketId);
      onToast('Ticket enviado a soporte correctamente.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `support_tickets/${ticketId}`);
      setFormError('No se pudo enviar el ticket. Inténtalo nuevamente en unos segundos.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderStatusIcon = (status: TicketStatus) => {
    if (status === 'resolved') return <CheckCircle2 size={12} />;
    if (status === 'in_progress') return <Clock size={12} />;
    return <AlertCircle size={12} />;
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box modal-settings modal-support"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-modal-title"
      >
        <div className="modal-settings-header">
          <div>
            <span className="modal-tag">AYUDA Y REPORTES</span>
            <h2 id="support-modal-title" className="modal-title" style={{ margin: 0 }}>
              Soporte de Bitácora
            </h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            title="Cerrar soporte"
            aria-label="Cerrar soporte"
          >
            <X size={16} />
          </button>
        </div>

        {!isVerifiedUser ? (
          <div className="support-guest-gate">
            <div className="settings-card">
              <span className="settings-card-label">CONECTA TU CUENTA PARA ESCRIBIR A SOPORTE</span>
              <p className="support-guest-copy">
                El canal de soporte está disponible para reportar problemas, enviar sugerencias o hacer consultas sobre tu cuaderno.
              </p>
              <p className="support-guest-copy">
                Como estás usando el modo local sin cuenta, inicia sesión con Google para asociar tus tickets a tu perfil y poder consultar las respuestas cuando quieras.
              </p>
              <div className="support-guest-actions">
                <button
                  type="button"
                  className="opt save"
                  onClick={() => {
                    onClose();
                    onLoginClick();
                  }}
                >
                  <Cloud size={13} />
                  <span>ENTRAR CON GOOGLE</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="settings-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'new'}
                className={`settings-tab ${activeTab === 'new' ? 'on' : ''}`}
                onClick={() => setActiveTab('new')}
              >
                <Send size={12} />
                <span>NUEVO TICKET</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'mine'}
                className={`settings-tab ${activeTab === 'mine' ? 'on' : ''}`}
                onClick={() => setActiveTab('mine')}
              >
                <MessageSquare size={12} />
                <span>MIS TICKETS ({tickets.length})</span>
              </button>
            </div>

            <div className="settings-body">
              {activeTab === 'new' && (
                <form className="support-form" onSubmit={handleSubmit}>
                  <div className="support-field">
                    <label className="settings-card-label">TIPO DE SOLICITUD</label>
                    <div className="support-type-bar" role="group" aria-label="Tipo de ticket">
                      {(['question', 'bug', 'suggestion'] as TicketType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={`support-type-btn ${type === t ? 'on' : ''}`}
                          onClick={() => setType(t)}
                        >
                          {TICKET_TYPE_LABELS[t]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="support-field">
                    <div className="support-field-head">
                      <label htmlFor="support-subject" className="settings-card-label" style={{ marginBottom: 0 }}>
                        ASUNTO
                      </label>
                      <span className="support-counter">{subject.trim().length} / 120</span>
                    </div>
                    <input
                      id="support-subject"
                      type="text"
                      className="support-input"
                      placeholder="Ej. Error al arrastrar contextos en tablet…"
                      maxLength={120}
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        if (formError) setFormError(null);
                      }}
                    />
                  </div>

                  <div className="support-field">
                    <div className="support-field-head">
                      <label htmlFor="support-message" className="settings-card-label" style={{ marginBottom: 0 }}>
                        DETALLE
                      </label>
                      <span className="support-counter">{message.trim().length} / 2000</span>
                    </div>
                    <textarea
                      id="support-message"
                      className="support-textarea"
                      rows={5}
                      placeholder="Cuéntanos qué ocurrió, qué esperabas ver o qué consulta tienes…"
                      maxLength={2000}
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (formError) setFormError(null);
                      }}
                    />
                  </div>

                  {formError && <p className="support-error">{formError}</p>}

                  <div className="support-form-foot">
                    <span className="support-sender-note">
                      Remitente: {user?.email}
                    </span>
                    <button
                      type="submit"
                      className="opt save"
                      disabled={isSubmitting}
                    >
                      <Send size={12} />
                      <span>{isSubmitting ? 'ENVIANDO…' : 'ENVIAR TICKET'}</span>
                    </button>
                  </div>
                </form>
              )}

              {activeTab === 'mine' && (
                <div className="support-list-wrap">
                  {ticketsLoading ? (
                    <div className="support-skeleton-list" aria-busy="true">
                      <div className="support-skeleton-row" />
                      <div className="support-skeleton-row" />
                    </div>
                  ) : ticketsError ? (
                    <div className="settings-card">
                      <p className="support-error" style={{ marginBottom: 0 }}>
                        {ticketsError}
                      </p>
                    </div>
                  ) : tickets.length === 0 ? (
                    <div className="settings-card support-empty">
                      <p className="settings-row-desc" style={{ marginBottom: '12px' }}>
                        Todavía no has enviado ningún ticket de soporte.
                      </p>
                      <button
                        type="button"
                        className="opt save"
                        onClick={() => setActiveTab('new')}
                      >
                        <Send size={12} />
                        <span>CREAR PRIMER TICKET</span>
                      </button>
                    </div>
                  ) : (
                    <ul className="support-ticket-list">
                      {tickets.map((tk) => {
                        const isExpanded = expandedId === tk.id || Boolean(tk.adminReply);
                        return (
                          <li key={tk.id} className="support-ticket-item">
                            <button
                              type="button"
                              className="support-ticket-summary"
                              onClick={() => setExpandedId((prev) => (prev === tk.id ? null : tk.id))}
                              aria-expanded={isExpanded}
                            >
                              <div className="support-ticket-main">
                                <span className="support-ticket-subject">{tk.subject}</span>
                                <span className="support-ticket-meta">
                                  <span>{TICKET_TYPE_LABELS[tk.type]}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatTicketDate(tk.createdAtMs)}</span>
                                </span>
                              </div>
                              <span className={`ticket-status status-${tk.status}`}>
                                {renderStatusIcon(tk.status)}
                                <span>{TICKET_STATUS_LABELS[tk.status]}</span>
                              </span>
                            </button>

                            {isExpanded && (
                              <div className="support-ticket-detail">
                                <p className="support-ticket-body">{tk.message}</p>
                                {tk.adminReply && (
                                  <div className="support-reply-box">
                                    <span className="settings-card-label" style={{ marginBottom: '4px' }}>
                                      RESPUESTA DE SOPORTE
                                    </span>
                                    <p className="support-reply-text">{tk.adminReply}</p>
                                  </div>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        <div className="modal-acts" style={{ marginTop: '16px' }}>
          <button type="button" className="opt" onClick={onClose}>
            CERRAR
          </button>
        </div>
      </div>
    </div>
  );
};
