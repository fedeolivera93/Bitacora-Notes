import React, { useState } from 'react';

interface PrivacyModalProps {
  isOpen: boolean;
  requireAcknowledgement?: boolean;
  onAccept: () => void;
  onClose?: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({
  isOpen,
  requireAcknowledgement = false,
  onAccept,
  onClose,
}) => {
  const [acknowledged, setAcknowledged] = useState(false);

  if (!isOpen) return null;

  const handleDismiss = () => {
    if (requireAcknowledgement) return; // Cannot dismiss by clicking outside if acknowledgement is required
    if (onClose) onClose();
    else onAccept();
  };

  const handleConfirm = () => {
    if (requireAcknowledgement && !acknowledged) return;
    onAccept();
  };

  return (
    <div className="modal-overlay" onClick={handleDismiss}>
      <div
        className="modal-box modal-privacy"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="modal-tag">SOBRE TU PRIVACIDAD</span>
        <h2 className="modal-title">Tu privacidad en Bitácora</h2>

        <div className="privacy-section">
          <div className="privacy-item">
            <span className="privacy-item-title">Dónde se guardan</span>
            <p className="privacy-item-desc">
              En la nube de Google (Firestore), asociadas a tu cuenta de Google. Google cifra los datos en tránsito y en reposo.
            </p>
          </div>

          <div className="privacy-item">
            <span className="privacy-item-title">Quién puede verlas</span>
            <p className="privacy-item-desc">
              Solo tu cuenta desde la app. Otros usuarios no ven tus notas. Pero no hay cifrado de extremo a extremo: quien administra el proyecto tiene acceso técnico a la base de datos y a los correos de las cuentas registradas.
            </p>
          </div>

          <div className="privacy-item">
            <span className="privacy-item-title">Qué no guardar</span>
            <p className="privacy-item-desc">
              Contraseñas, datos bancarios, documentos de identidad, información médica ni nada que no quieras que alguien pueda llegar a ver.
            </p>
          </div>

          <div className="privacy-item">
            <span className="privacy-item-title">Proyecto personal</span>
            <p className="privacy-item-desc">
              Sin garantías de disponibilidad; puede cambiar o cerrarse. Exporta una copia de vez en cuando con «Exportar respaldo».
            </p>
          </div>

          <div className="privacy-item">
            <span className="privacy-item-title">Tu control</span>
            <p className="privacy-item-desc">
              Puedes exportar tus datos en JSON y eliminar tu cuenta y tus datos cuando quieras desde la propia app.
            </p>
          </div>
        </div>

        {requireAcknowledgement && (
          <label className="privacy-ack">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            <span>Entiendo que mis notas no son completamente privadas</span>
          </label>
        )}

        <div className="modal-acts">
          {!requireAcknowledgement && onClose && (
            <button type="button" className="opt" onClick={onClose}>
              CERRAR
            </button>
          )}

          <button
            type="button"
            className={`opt ${requireAcknowledgement && !acknowledged ? '' : 'save'}`}
            disabled={requireAcknowledgement && !acknowledged}
            onClick={handleConfirm}
            style={
              requireAcknowledgement && !acknowledged
                ? { opacity: 0.4, cursor: 'not-allowed' }
                : undefined
            }
          >
            ENTENDIDO
          </button>
        </div>
      </div>
    </div>
  );
};
