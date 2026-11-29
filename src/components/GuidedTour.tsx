import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight, X, Compass } from 'lucide-react';

interface TourBullet {
  label: string;
  text: string;
}

interface TourStep {
  id: string;
  kicker: string;
  title: string;
  summary: string;
  bullets: TourBullet[];
  targetSelector?: string;
  preferredView?: 'today' | 'first-context';
}

interface GuidedTourProps {
  isOpen: boolean;
  currentView: string;
  firstContextId: string | null;
  onSwitchView: (view: string) => void;
  onClose: () => void;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    kicker: 'BIENVENIDA',
    title: 'Tu cuaderno de trabajo sin ruido',
    summary:
      'Bitácora separa tus pendientes diarios de tus proyectos permanentes en dos espacios complementarios: «Mis notas» y «Contextos».',
    bullets: [
      {
        label: 'Mis notas',
        text: 'Tu bandeja operativa del día a día, organizada por cuándo quieres atender cada nota.',
      },
      {
        label: 'Contextos',
        text: 'Espacios temáticos persistentes para agrupar proyectos, clientes, áreas de vida o documentación.',
      },
      {
        label: 'Guardado automático',
        text: 'Todo se guarda al instante en tu cuenta de Google o de forma local en tu navegador.',
      },
    ],
  },
  {
    id: 'mis-notas',
    kicker: 'MIS NOTAS',
    title: 'Agenda rápida: Hoy, Mañana y Algún día',
    summary:
      'En «Mis notas» capturas tareas y recordatorios al vuelo y decides su momento con tres bandejas temporales.',
    bullets: [
      {
        label: 'Rotación automática',
        text: 'Al comenzar un nuevo día, todo lo que dejaste en «Mañana» pasa automáticamente a «Hoy».',
      },
      {
        label: 'Marca «DE AYER»',
        text: 'Las tareas de «Hoy» que quedaron abiertas de días anteriores se señalan para que no se pierdan.',
      },
      {
        label: 'Prioridad',
        text: 'Usa «URGENTE» o fija una nota como «Foco del día» para mantenerla siempre visible arriba.',
      },
    ],
    targetSelector: '.add',
    preferredView: 'today',
  },
  {
    id: 'quick-actions',
    kicker: 'NOTAS RÁPIDAS',
    title: 'Organiza y mueve notas sin fricción',
    summary:
      'Cada nota de «Mis notas» puede reorganizarse sobre la marcha o derivarse a un proyecto en cuanto crezca.',
    bullets: [
      {
        label: 'Reordenar y aplazar',
        text: 'En escritorio puedes arrastrar notas entre listas; en móvil usa los botones de acción inferiores.',
      },
      {
        label: 'Enviar «A CONTEXTO»',
        text: '¿Una nota rápida pertenece a un proyecto? Muévela directo a cualquier contexto con su selector.',
      },
      {
        label: 'Descripción extra',
        text: 'Pulsa «+ DESCRIPCIÓN» o edita una nota para añadir detalles o enlaces.',
      },
    ],
    targetSelector: '.tlist, .hintline',
    preferredView: 'today',
  },
  {
    id: 'what-is-context',
    kicker: '¿QUÉ ES UN CONTEXTO?',
    title: 'Carpetas vivas para cada área o proyecto',
    summary:
      'Un contexto es un espacio independiente (por ejemplo: Personal, Trabajo, Clientes o Estudios) que mantiene separado todo lo relacionado con ese tema.',
    bullets: [
      {
        label: 'Crea los tuyos',
        text: 'Pulsa «+ AÑADIR CONTEXTO» en la barra de navegación para crear tantos espacios como necesites.',
      },
      {
        label: 'Reordena libremente',
        text: 'Arrastra los contextos para cambiar su orden (en móvil o tablet, mantén presionado un momento).',
      },
      {
        label: 'Gestión segura',
        text: 'Puedes renombrar un contexto cuando quieras y eliminarlo una vez vacíes sus notas y páginas.',
      },
    ],
    targetSelector: '.nav',
    preferredView: 'today',
  },
  {
    id: 'context-notes',
    kicker: 'DENTRO DE UN CONTEXTO',
    title: 'Notas de contexto, Grupos y Páginas',
    summary:
      'A diferencia de «Mis notas», las notas dentro de un contexto no se dividen por Hoy, Mañana o Algún día: funcionan como un tablero fijo para ese proyecto.',
    bullets: [
      {
        label: 'Notas de contexto',
        text: 'Permanecen organizadas en el proyecto hasta que las completes, sin rotar por fechas.',
      },
      {
        label: 'Grupos internos',
        text: 'Subdivide un contexto en bloques colapsables (ej. Reuniones, Ideas, Entregables) con sus propias notas.',
      },
      {
        label: 'Páginas extensas',
        text: 'Redacta documentos largos con formato, listas, citas y tablas editables.',
      },
    ],
    targetSelector: '.grp',
    preferredView: 'first-context',
  },
  {
    id: 'search-trash',
    kicker: 'BUSCADOR Y PAPELERA',
    title: 'Encuentra todo y recupera lo borrado',
    summary:
      'Trabaja con tranquilidad sabiendo que todo es localizable al instante y reversible.',
    bullets: [
      {
        label: 'Buscador rápido ( / )',
        text: 'Pulsa la tecla «/» o toca el buscador superior para filtrar notas, grupos y páginas en segundos.',
      },
      {
        label: 'Papelera (15 días)',
        text: 'Lo que borras —y las tareas completadas tras 3 días— se guarda en la Papelera para restaurarlo a su lugar original.',
      },
      {
        label: 'Respaldo y Ajustes',
        text: 'Exporta o importa todo tu cuaderno en JSON y vuelve a abrir este recorrido cuando quieras desde Ajustes o el pie.',
      },
    ],
    targetSelector: '.srch',
    preferredView: 'today',
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const GuidedTour: React.FC<GuidedTourProps> = ({
  isOpen,
  currentView,
  firstContextId,
  onSwitchView,
  onClose,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlightRect, setSpotlightRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  const cardRef = useRef<HTMLDivElement>(null);

  // Reset to first step whenever tour opens
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    }
  }, [isOpen]);

  const step = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];

  // Switch view if step specifies a preferred view
  useEffect(() => {
    if (!isOpen) return;
    if (step.preferredView === 'today' && currentView !== 'today') {
      onSwitchView('today');
    } else if (
      step.preferredView === 'first-context' &&
      firstContextId &&
      currentView !== firstContextId
    ) {
      onSwitchView(firstContextId);
    }
  }, [isOpen, step.preferredView, currentView, firstContextId, onSwitchView]);

  // Measure target element rect cleanly
  const measureTarget = useCallback(
    (shouldScroll: boolean) => {
      if (!isOpen) return;
      setViewport({ w: window.innerWidth, h: window.innerHeight });

      if (!step.targetSelector) {
        setSpotlightRect(null);
        return;
      }

      // If step asks for first-context but none exists, keep centered card without spotlight
      if (step.preferredView === 'first-context' && !firstContextId) {
        setSpotlightRect(null);
        return;
      }

      const el = document.querySelector(step.targetSelector) as HTMLElement | null;
      if (!el) {
        setSpotlightRect(null);
        return;
      }

      if (shouldScroll) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }

      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) {
        setSpotlightRect(null);
        return;
      }

      const pad = 6;
      const clampedTop = Math.max(4, r.top - pad);
      const clampedLeft = Math.max(4, r.left - pad);
      const clampedWidth = Math.min(window.innerWidth - clampedLeft - 4, r.width + pad * 2);
      const clampedHeight = Math.min(window.innerHeight - clampedTop - 4, r.height + pad * 2);

      setSpotlightRect({
        top: clampedTop,
        left: clampedLeft,
        width: Math.max(24, clampedWidth),
        height: Math.max(24, clampedHeight),
      });
    },
    [isOpen, step.targetSelector, step.preferredView, firstContextId]
  );

  useEffect(() => {
    if (!isOpen) {
      setSpotlightRect(null);
      return;
    }

    const t1 = setTimeout(() => measureTarget(true), 60);
    const t2 = setTimeout(() => measureTarget(false), 320);

    const handleReposition = () => measureTarget(false);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, stepIndex, currentView, measureTarget]);

  // Keyboard navigation inside tour
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (stepIndex < TOUR_STEPS.length - 1) {
          setStepIndex((prev) => prev + 1);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (stepIndex > 0) {
          setStepIndex((prev) => prev - 1);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, stepIndex, onClose]);

  if (!isOpen) return null;

  const isMobile = viewport.w <= 640;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Compute desktop floating card position near spotlight without overflowing viewport
  const getDesktopCardStyle = (): React.CSSProperties => {
    if (isMobile) return {};

    const cardWidth = Math.min(460, viewport.w - 32);
    const estimatedHeight = 360;
    const margin = 16;

    if (!spotlightRect || spotlightRect.height > viewport.h * 0.62) {
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: `${cardWidth}px`,
      };
    }

    const spaceBelow = viewport.h - (spotlightRect.top + spotlightRect.height);
    const spaceAbove = spotlightRect.top;
    const spaceRight = viewport.w - (spotlightRect.left + spotlightRect.width);

    // If target is tall/narrow on the left (e.g. sidebar .nav), place card to its right
    if (spotlightRect.width < 320 && spaceRight >= cardWidth + margin * 2) {
      const top = Math.max(
        margin,
        Math.min(spotlightRect.top, viewport.h - estimatedHeight - margin)
      );
      return {
        top: `${top}px`,
        left: `${spotlightRect.left + spotlightRect.width + margin}px`,
        width: `${cardWidth}px`,
      };
    }

    let left = spotlightRect.left;
    if (left + cardWidth > viewport.w - margin) {
      left = viewport.w - cardWidth - margin;
    }
    left = Math.max(margin, left);

    if (spaceBelow >= estimatedHeight + margin) {
      return {
        top: `${spotlightRect.top + spotlightRect.height + margin}px`,
        left: `${left}px`,
        width: `${cardWidth}px`,
      };
    }

    if (spaceAbove >= estimatedHeight + margin) {
      return {
        bottom: `${viewport.h - spotlightRect.top + margin}px`,
        left: `${left}px`,
        width: `${cardWidth}px`,
      };
    }

    // Fallback centered cleanly
    return {
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: `${cardWidth}px`,
    };
  };

  return (
    <>
      {/* Backdrop click blocker */}
      <div
        className={`tour-backdrop ${spotlightRect ? 'has-spotlight' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Spotlight cutout */}
      {spotlightRect && (
        <div
          className="tour-spotlight"
          style={{
            top: `${spotlightRect.top}px`,
            left: `${spotlightRect.left}px`,
            width: `${spotlightRect.width}px`,
            height: `${spotlightRect.height}px`,
          }}
          aria-hidden="true"
        />
      )}

      {/* Tour Card */}
      <div
        ref={cardRef}
        className={`tour-card ${isMobile ? 'mobile' : 'desktop'}`}
        style={getDesktopCardStyle()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-step-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tour-header">
          <div className="tour-meta">
            <Compass size={13} className="tour-meta-icon" />
            <span>RECORRIDO</span>
            <span aria-hidden="true">·</span>
            <span>
              {String(stepIndex + 1).padStart(2, '0')} /{' '}
              {String(TOUR_STEPS.length).padStart(2, '0')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tour-meta-kicker">{step.kicker}</span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            title="Cerrar recorrido"
            aria-label="Cerrar recorrido"
          >
            <X size={15} />
          </button>
        </div>

        <h2 id="tour-step-title" className="tour-title">
          {step.title}
        </h2>
        <p className="tour-summary">{step.summary}</p>

        <ul className="tour-bullets">
          {step.bullets.map((b, i) => (
            <li key={i} className="tour-bullet-item">
              <strong className="tour-bullet-label">{b.label}:</strong>{' '}
              <span className="tour-bullet-text">{b.text}</span>
            </li>
          ))}
        </ul>

        {/* Step dots indicator */}
        <div className="tour-progress" aria-label="Progreso del recorrido">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              className={`tour-progress-bar ${idx === stepIndex ? 'active' : idx < stepIndex ? 'done' : ''}`}
              onClick={() => setStepIndex(idx)}
              aria-label={`Ir al paso ${idx + 1}: ${s.title}`}
              title={`${idx + 1}. ${s.title}`}
            />
          ))}
        </div>

        <div className="tour-footer">
          <button type="button" className="tour-skip-btn" onClick={onClose}>
            {isLast ? 'CERRAR' : 'OMITIR'}
          </button>

          <div className="tour-nav-btns">
            {!isFirst && (
              <button
                type="button"
                className="opt tour-btn"
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              >
                <ChevronLeft size={13} />
                <span>ANTERIOR</span>
              </button>
            )}
            <button
              type="button"
              className="opt save tour-btn"
              onClick={() => {
                if (isLast) {
                  onClose();
                } else {
                  setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1));
                }
              }}
            >
              <span>{isLast ? 'EMPEZAR' : 'SIGUIENTE'}</span>
              {!isLast && <ChevronRight size={13} />}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
