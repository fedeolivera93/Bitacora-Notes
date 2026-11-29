import React from 'react';

interface SessionExpiredModalProps {
  isOpen: boolean;
  onLogin: () => void;
  onDownloadBackup: () => void;
  isLoading: boolean;
}

export const SessionExpiredModal: React.FC<SessionExpiredModalProps> = ({
  isOpen,
  onLogin,
  onDownloadBackup,
  isLoading,
}) => {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" style={{ zIndex: 120 }}>
      <div className="modal-box" style={{ maxWidth: '460px' }}>
        <span className="modal-tag" style={{ color: 'var(--accent)' }}>
          SESIÓN FINALIZADA
        </span>
        <h2 className="modal-title">Tu sesión ha caducado</h2>
        <p className="modal-text">
          Tu sesión con Google se ha cerrado por inactividad o seguridad. Tus notas
          más recientes siguen a salvo en este navegador, pero debes volver a iniciar sesión
          para continuar guardando en la nube.
        </p>
        <div className="modal-acts">
          <button
            type="button"
            className="opt"
            style={{ marginRight: 'auto' }}
            onClick={onDownloadBackup}
            title="Descargar una copia de seguridad en formato JSON"
          >
            DESCARGAR COPIA (JSON)
          </button>
          <button
            type="button"
            className="opt save"
            onClick={onLogin}
            disabled={isLoading}
            style={{ fontWeight: 600 }}
          >
            {isLoading ? 'CONECTANDO...' : 'INICIAR SESIÓN CON GOOGLE'}
          </button>
        </div>
      </div>
    </div>
  );
};
