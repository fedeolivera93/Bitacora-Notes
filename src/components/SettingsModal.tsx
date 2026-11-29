import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Settings,
  X,
  User as UserIcon,
  LogOut,
  Trash2,
  Download,
  Upload,
  Shield,
  Keyboard,
  Sliders,
  Check,
  Cloud,
  HardDrive,
  ExternalLink,
  Compass,
  LifeBuoy,
  ShieldCheck,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  isGuest: boolean;
  onLoginClick: () => void;
  onLogoutClick: () => void;
  onDeleteAccountClick: () => void;
  onOpenPrivacy: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  confirmDeleteTask: boolean;
  onToggleConfirmDeleteTask: () => void;
  onStartTour?: () => void;
  onOpenSupport?: () => void;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  stats: {
    totalTasks: number;
    openTasks: number;
    completedTasks: number;
    contextsCount: number;
    groupsCount: number;
    pagesCount: number;
    trashCount: number;
  };
}

type SettingsTab = 'general' | 'account' | 'data' | 'shortcuts';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  user,
  isGuest,
  onLoginClick,
  onLogoutClick,
  onDeleteAccountClick,
  onOpenPrivacy,
  onExportJson,
  onImportJson,
  confirmDeleteTask,
  onToggleConfirmDeleteTask,
  onStartTour,
  onOpenSupport,
  isAdmin = false,
  onOpenAdmin,
  stats,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box modal-settings"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="modal-settings-header">
          <div>
            <span className="modal-tag">CONFIGURACIÓN</span>
            <h2 id="settings-title" className="modal-title" style={{ margin: 0 }}>
              Ajustes del cuaderno
            </h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            title="Cerrar ajustes"
            aria-label="Cerrar ajustes"
          >
            <X size={16} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="settings-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            className={`settings-tab ${activeTab === 'general' ? 'on' : ''}`}
            onClick={() => setActiveTab('general')}
          >
            <Sliders size={13} />
            <span>GENERAL</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'account'}
            className={`settings-tab ${activeTab === 'account' ? 'on' : ''}`}
            onClick={() => setActiveTab('account')}
          >
            <UserIcon size={13} />
            <span>CUENTA</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'data'}
            className={`settings-tab ${activeTab === 'data' ? 'on' : ''}`}
            onClick={() => setActiveTab('data')}
          >
            <Download size={13} />
            <span>DATOS Y COPIA</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shortcuts'}
            className={`settings-tab ${activeTab === 'shortcuts' ? 'on' : ''}`}
            onClick={() => setActiveTab('shortcuts')}
          >
            <Keyboard size={13} />
            <span>ATAJOS</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="settings-body">
          {/* TAB 1: GENERAL */}
          {activeTab === 'general' && (
            <div className="settings-section">
              <div className="settings-card">
                <span className="settings-card-label">PREFERENCIAS DE INTERACCIÓN</span>

                <div className="settings-row">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Confirmar al eliminar notas y páginas</span>
                    <span className="settings-row-desc">
                      Muestra un diálogo de confirmación previo para prevenir eliminaciones accidentales. Si está desactivado, se eliminan directamente mostrando un cartel temporal para deshacer la acción.
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={confirmDeleteTask}
                    className={`settings-switch ${confirmDeleteTask ? 'on' : ''}`}
                    onClick={onToggleConfirmDeleteTask}
                  >
                    <span className="settings-switch-thumb" />
                  </button>
                </div>

                {onStartTour && (
                  <div
                    className="settings-row"
                    style={{
                      marginTop: '12px',
                      paddingTop: '12px',
                      borderTop: '1px dashed var(--line-soft)',
                    }}
                  >
                    <div className="settings-row-info">
                      <span className="settings-row-title">Recorrido guiado de Bitácora</span>
                      <span className="settings-row-desc">
                        Repasa paso a paso cómo funcionan «Mis notas», los contextos, grupos, páginas y la papelera.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="opt"
                      onClick={() => {
                        onClose();
                        onStartTour();
                      }}
                    >
                      <Compass size={12} />
                      <span>VER GUÍA</span>
                    </button>
                  </div>
                )}

                {onOpenSupport && (
                  <div
                    className="settings-row"
                    style={{
                      marginTop: '12px',
                      paddingTop: '12px',
                      borderTop: '1px dashed var(--line-soft)',
                    }}
                  >
                    <div className="settings-row-info">
                      <span className="settings-row-title">Soporte y reportes</span>
                      <span className="settings-row-desc">
                        Envía consultas, reporta un problema o sigue el estado de tus tickets abiertos.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="opt"
                      onClick={() => {
                        onClose();
                        onOpenSupport();
                      }}
                    >
                      <LifeBuoy size={12} />
                      <span>SOPORTE</span>
                    </button>
                  </div>
                )}

                {isAdmin && onOpenAdmin && (
                  <div
                    className="settings-row"
                    style={{
                      marginTop: '12px',
                      paddingTop: '12px',
                      borderTop: '1px dashed var(--line-soft)',
                    }}
                  >
                    <div className="settings-row-info">
                      <span className="settings-row-title">Panel privado de administración</span>
                      <span className="settings-row-desc">
                        Métricas generales de uso y bandeja completa de tickets de soporte.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="opt save"
                      onClick={() => {
                        onClose();
                        onOpenAdmin();
                      }}
                    >
                      <ShieldCheck size={12} />
                      <span>ABRIR PANEL</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Explicación detallada de Papelera y Retención */}
              <div className="settings-card">
                <span className="settings-card-label">POLÍTICA DE PAPELERA Y RETENCIÓN</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', fontSize: '13px', lineHeight: '1.5' }}>
                  <div>
                    <strong>• Retención de 15 días:</strong> Las notas y páginas eliminadas se conservan en la Papelera durante 15 días continuos. Cumplido este plazo, se eliminan permanentemente.
                  </div>
                  <div>
                    <strong>• Restablecimiento a su lugar original:</strong> Cualquier elemento puede recuperarse a su contexto o grupo exacto de origen en cualquier momento antes de expirar.
                  </div>
                  <div>
                    <strong>• Notas completadas (3 días):</strong> Las tareas completadas se trasladan automáticamente a la papelera pasados 3 días para mantener tus listas limpias y enfocadas.
                  </div>
                  <div>
                    <strong>• Opción de deshacer:</strong> Cada eliminación muestra un aviso en pantalla durante unos segundos con un botón «Deshacer» para revertir la acción al instante.
                  </div>
                </div>
              </div>

              {/* Estadísticas del cuaderno */}
              <div className="settings-card">
                <span className="settings-card-label">RESUMEN DEL CUADERNO</span>
                <div className="settings-stats-grid">
                  <div className="stat-box">
                    <span className="stat-val">{stats.openTasks}</span>
                    <span className="stat-lbl">NOTAS PENDIENTES</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-val">{stats.completedTasks}</span>
                    <span className="stat-lbl">NOTAS RESUELTAS</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-val">{stats.contextsCount}</span>
                    <span className="stat-lbl">CONTEXTOS</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-val">{stats.groupsCount}</span>
                    <span className="stat-lbl">GRUPOS</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-val">{stats.pagesCount || 0}</span>
                    <span className="stat-lbl">PÁGINAS</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-val">{stats.trashCount || 0}</span>
                    <span className="stat-lbl">EN PAPELERA</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ACCOUNT */}
          {activeTab === 'account' && (
            <div className="settings-section">
              {user ? (
                <>
                  <div className="settings-card">
                    <span className="settings-card-label">SESIÓN ACTIVA</span>
                    <div className="settings-user-profile">
                      <div className="user-avatar large">
                        {user.photoURL ? (
                          <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
                        ) : (
                          (user.displayName || user.email || 'U')[0].toUpperCase()
                        )}
                      </div>
                      <div className="settings-user-details">
                        <span className="settings-user-name">{user.displayName || 'Usuario de Google'}</span>
                        <span className="settings-user-email">{user.email || 'Sin correo asociado'}</span>
                        <span className="settings-sync-tag">
                          <Cloud size={11} />
                          <span>SINCRONIZADO EN LA NUBE (FIREBASE)</span>
                        </span>
                      </div>
                    </div>

                    <div className="settings-actions-group">
                      <button
                        type="button"
                        className="opt"
                        onClick={() => {
                          onClose();
                          onLogoutClick();
                        }}
                      >
                        <LogOut size={12} />
                        CERRAR SESIÓN
                      </button>
                    </div>
                  </div>

                  {/* Zona de peligro */}
                  <div className="settings-card danger">
                    <span className="settings-card-label bad">ZONA DE PELIGRO</span>
                    <div className="settings-row">
                      <div className="settings-row-info">
                        <span className="settings-row-title">Eliminar cuenta y cuaderno</span>
                        <span className="settings-row-desc">
                          Borra permanentemente tu cuenta y todos los datos asociados en la base de datos de Firestore. Esta acción no se puede deshacer.
                        </span>
                      </div>
                      <button
                        type="button"
                        className="opt bad"
                        onClick={() => {
                          onClose();
                          onDeleteAccountClick();
                        }}
                      >
                        <Trash2 size={12} />
                        ELIMINAR CUENTA
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="settings-card">
                  <span className="settings-card-label">MODO LOCAL (INVITADO)</span>
                  <p className="settings-row-desc" style={{ marginBottom: '14px' }}>
                    Actualmente estás utilizando Bitácora en modo local. Tus notas viven únicamente en este navegador y dispositivo.
                  </p>
                  <button
                    type="button"
                    className="opt save"
                    onClick={() => {
                      onClose();
                      onLoginClick();
                    }}
                  >
                    <Cloud size={12} />
                    CONECTAR CON GOOGLE
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DATA & BACKUP */}
          {activeTab === 'data' && (
            <div className="settings-section">
              <div className="settings-card">
                <span className="settings-card-label">COPIA DE SEGURIDAD</span>
                <div className="settings-row">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Exportar cuaderno (JSON)</span>
                    <span className="settings-row-desc">
                      Descarga una copia completa de tus notas, tareas resueltas, contextos y grupos en formato JSON legible.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="opt"
                    onClick={onExportJson}
                  >
                    <Download size={12} />
                    EXPORTAR
                  </button>
                </div>

                <div className="settings-row" style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px dashed var(--line-soft)' }}>
                  <div className="settings-row-info">
                    <span className="settings-row-title">Importar cuaderno (JSON)</span>
                    <span className="settings-row-desc">
                      Restaura o añade notas y contextos desde un archivo de respaldo exportado previamente.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="opt"
                    onClick={() => {
                      onClose();
                      onImportJson();
                    }}
                  >
                    <Upload size={12} />
                    IMPORTAR
                  </button>
                </div>
              </div>

              {/* Privacidad */}
              <div className="settings-card">
                <span className="settings-card-label">PRIVACIDAD Y ALMACENAMIENTO</span>
                <div className="settings-row">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Detalles de privacidad</span>
                    <span className="settings-row-desc">
                      Consulta la información sobre dónde se alojan tus datos y las precauciones recomendadas.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="opt"
                    onClick={() => {
                      onClose();
                      onOpenPrivacy();
                    }}
                  >
                    <Shield size={12} />
                    VER POLÍTICA
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: KEYBOARD SHORTCUTS */}
          {activeTab === 'shortcuts' && (
            <div className="settings-section">
              <div className="settings-card">
                <span className="settings-card-label">ATAJOS DE TECLADO</span>
                <div className="shortcuts-list">
                  <div className="shortcut-item">
                    <span className="shortcut-desc">Buscar notas o filtrar al instante</span>
                    <kbd className="shortcut-key">/</kbd>
                  </div>
                  <div className="shortcut-item">
                    <span className="shortcut-desc">Añadir nueva nota desde el formulario</span>
                    <kbd className="shortcut-key">Enter</kbd>
                  </div>
                  <div className="shortcut-item">
                    <span className="shortcut-desc">Guardar edición de nota</span>
                    <kbd className="shortcut-key">Enter</kbd>
                  </div>
                  <div className="shortcut-item">
                    <span className="shortcut-desc">Cancelar edición o cerrar buscador / modales</span>
                    <kbd className="shortcut-key">Esc</kbd>
                  </div>
                </div>
              </div>

              <div className="settings-card">
                <span className="settings-card-label">ACERCA DE BITÁCORA</span>
                <p className="settings-row-desc">
                  Bitácora v2.5 · Cuaderno brutalista y tipográfico concebido para trabajo enfocado, gestión diaria y organización por contextos sin distracciones.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="modal-acts" style={{ marginTop: '20px' }}>
          <button type="button" className="opt" onClick={onClose}>
            CERRAR
          </button>
        </div>
      </div>
    </div>
  );
};
