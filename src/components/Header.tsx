import React, { useState, useRef, useEffect } from 'react';
import { Search, PencilLine, Trash2 } from 'lucide-react';
import { BitacoraState, ContextItem, isoWeek, dayOfYear, dstr } from '../types';

interface HeaderProps {
  state: BitacoraState;
  currentView: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onRenameContext: (ctxId: string, newName: string) => void;
  onDeleteContext: (ctxId: string) => void;
  saveStatus: 'saved' | 'saving' | 'error';
  saveCountdown?: number | null;
  isGuest: boolean;
  onRetrySave?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  state,
  currentView,
  searchQuery,
  onSearchChange,
  onClearSearch,
  onRenameContext,
  onDeleteContext,
  saveStatus,
  saveCountdown,
  isGuest,
  onRetrySave,
}) => {
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const activeCtx = state.ctx.find((c) => c.id === currentView);

  useEffect(() => {
    setConfirmDelete(false);
    setIsRenaming(false);
  }, [currentView]);

  useEffect(() => {
    if (isRenaming && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [isRenaming]);

  // Global keydown for '/'
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement &&
        !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleStartRename = () => {
    if (activeCtx) {
      setRenameValue(activeCtx.name);
      setIsRenaming(true);
    }
  };

  const handleCommitRename = () => {
    if (activeCtx && renameValue.trim()) {
      onRenameContext(activeCtx.id, renameValue.trim());
    }
    setIsRenaming(false);
  };

  const mastHTML = (sub: string) => (
    <div className="mast">
      <div className="m-left">
        <span className="m-title">{sub}</span>
        {isGuest ? (
          <span className="sync-badge saved" title="Tus cambios se guardan localmente en este navegador">
            ● LOCAL
          </span>
        ) : saveStatus === 'saving' ? (
          <span className="sync-badge saving" title="Guardando cambios en Firestore...">
            ○ GUARDANDO {saveCountdown ? `${saveCountdown}s` : '...'}
          </span>
        ) : saveStatus === 'error' ? (
          <span className="sync-badge error" title="Hubo un error al guardar en la nube">
            ▲ ERROR DE GUARDADO
            {onRetrySave && (
              <button
                type="button"
                className="lk"
                style={{ marginLeft: '5px', textDecoration: 'underline' }}
                onClick={onRetrySave}
              >
                REINTENTAR
              </button>
            )}
          </span>
        ) : (
          <span className="sync-badge saved" title="Sincronizado y guardado en Firestore">
            ● GUARDADO
          </span>
        )}
      </div>
      <label className="srch">
        <Search size={13} />
        <input
          ref={searchInputRef}
          id="q"
          placeholder="Buscar  ( / )"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onClearSearch();
            }
          }}
        />
      </label>
    </div>
  );

  if (currentView === 'today') {
    const d = new Date();
    const dw = new Intl.DateTimeFormat('es', { weekday: 'long' }).format(d);
    const mes = new Intl.DateTimeFormat('es', { month: 'long' }).format(d);
    const genTasks = state.tasks.filter((t) => !t.ctx);
    const openTasks = genTasks.filter((t) => !t.done);
    const urg = openTasks.filter((t) => t.urgent).length;
    const doneToday = genTasks.filter((t) => t.done && t.doneAt === dstr()).length;

    const dots = Array.from({ length: 7 }, (_, i) => {
      const dd = new Date();
      dd.setDate(dd.getDate() - (6 - i));
      const k = dstr(dd);
      const isFilled = (state.log[k] || 0) > 0;
      const isToday = k === dstr();
      return (
        <span
          key={k}
          className={`d ${isFilled ? 'f' : ''} ${isToday ? 't' : ''}`}
        />
      );
    });

    return (
      <header className="head" id="head">
        {mastHTML('MIS NOTAS')}
        <h1 className="date">
          Mis Notas
          <span className="yr">
            {d.getDate()} <em>de {mes}</em>
          </span>
        </h1>
        <p className="almanac">
          {dw.toUpperCase()} · SEMANA {isoWeek(d)} · DÍA {dayOfYear(d)} DEL AÑO
          <span className="dots">{dots}</span>
        </p>
        <div className="rule" />
        <p className="ledger">
          {openTasks.length} NOTAS PENDIENTES
          {urg > 0 ? (
            <> · <b className="bad">{urg} URGENTE{urg === 1 ? '' : 'S'}</b></>
          ) : null}
          {' '}· {doneToday} HECHA{doneToday === 1 ? '' : 'S'} HOY
        </p>
      </header>
    );
  }

  if (currentView === 'search') {
    const q = searchQuery.trim().toLowerCase();
    const tn = state.tasks.filter((t) =>
      ((t.text || '') + ' ' + (t.note || '')).toLowerCase().includes(q)
    ).length;

    return (
      <header className="head" id="head">
        {mastHTML('BÚSQUEDA')}
        <h1 className="date">Resultados</h1>
        <div className="rule" />
        <p className="ledger">
          «{searchQuery}» · {tn} NOTAS ·{' '}
          <button type="button" className="lk" onClick={onClearSearch}>
            LIMPIAR
          </button>
        </p>
      </header>
    );
  }

  if (currentView === 'trash') {
    const trashItems = state.trash || [];
    const tasksCount = trashItems.filter((i) => i.type === 'task').length;
    const pagesCount = trashItems.filter((i) => i.type === 'page').length;

    return (
      <header className="head" id="head">
        {mastHTML('SISTEMA')}
        <h1 className="date">
          Papelera
          <span className="yr">
            {trashItems.length} {trashItems.length === 1 ? 'elemento' : 'elementos'}
          </span>
        </h1>
        <p className="almanac">
          RETENCIÓN AUTOMÁTICA POR 15 DÍAS · RECUPERACIÓN AL LUGAR DE ORIGEN
        </p>
        <div className="rule" />
        <p className="ledger">
          {tasksCount} NOTA{tasksCount === 1 ? '' : 'S'} · {pagesCount} PÁGINA{pagesCount === 1 ? '' : 'S'} · ARCHIVO TEMPORAL
        </p>
      </header>
    );
  }

  // Context view
  if (activeCtx) {
    const ctxTasks = state.tasks.filter((t) => t.ctx === activeCtx.id);
    const openTasks = ctxTasks.filter((t) => !t.done);
    const dn = ctxTasks.filter((t) => t.done).length;
    const urg = openTasks.filter((t) => t.urgent).length;
    const ctxNotes = state.notes.filter((n) => n.ctx === activeCtx.id);
    const ctxPages = (state.pages || []).filter((p) => p.ctx === activeCtx.id);

    const totalNotes = ctxTasks.length + ctxNotes.length;
    const totalPages = ctxPages.length;
    const hasItems = totalNotes > 0 || totalPages > 0;
    const isOnlyContext = state.ctx.length <= 1;

    return (
      <header className="head" id="head">
        {mastHTML('CONTEXTO')}
        <h1 className="date">
          {isRenaming ? (
            <input
              ref={renameInputRef}
              id="renctx-in"
              value={renameValue}
              maxLength={24}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={handleCommitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCommitRename();
                } else if (e.key === 'Escape') {
                  setIsRenaming(false);
                }
              }}
            />
          ) : (
            <>
              <span className="ctx-t">
                <span className="sw" style={{ '--c': activeCtx.color } as React.CSSProperties} />
                {activeCtx.name}
              </span>
              <span className="h-acts">
                <button
                  type="button"
                  className="a"
                  onClick={handleStartRename}
                  title="Cambiar nombre"
                >
                  <PencilLine size={16} />
                </button>
                <button
                  type="button"
                  className="a"
                  onClick={() => setConfirmDelete(true)}
                  title="Eliminar contexto"
                >
                  <Trash2 size={16} />
                </button>
              </span>
            </>
          )}
        </h1>

        {confirmDelete && (
          <div className="warn">
            {isOnlyContext ? (
              <>
                <p>
                  No es posible eliminar «{activeCtx.name}». Debes mantener al menos un contexto en el cuaderno.
                </p>
                <span>
                  <button
                    type="button"
                    className="opt"
                    onClick={() => setConfirmDelete(false)}
                  >
                    ENTENDIDO
                  </button>
                </span>
              </>
            ) : hasItems ? (
              <>
                <p>
                  Para eliminar un contexto primero elimina sus notas y páginas internas.
                  <span style={{ display: 'block', marginTop: '5px', opacity: 0.85, fontSize: '11px' }}>
                    (Actualmente contiene {totalNotes} {totalNotes === 1 ? 'nota' : 'notas'} y {totalPages} {totalPages === 1 ? 'página' : 'páginas'})
                  </span>
                </p>
                <span>
                  <button
                    type="button"
                    className="opt"
                    onClick={() => setConfirmDelete(false)}
                  >
                    ENTENDIDO
                  </button>
                </span>
              </>
            ) : (
              <>
                <p>
                  ¿Eliminar el contexto «{activeCtx.name}»? No contiene notas ni páginas internas.
                </p>
                <span>
                  <button
                    type="button"
                    className="opt bad"
                    onClick={() => {
                      onDeleteContext(activeCtx.id);
                      setConfirmDelete(false);
                    }}
                  >
                    ELIMINAR
                  </button>
                  <button
                    type="button"
                    className="opt"
                    onClick={() => setConfirmDelete(false)}
                  >
                    CANCELAR
                  </button>
                </span>
              </>
            )}
          </div>
        )}

        <div className="rule" />
        <p className="ledger">
          {openTasks.length} NOTAS PENDIENTES
          {urg > 0 ? (
            <> · <b className="bad">{urg} URGENTE{urg === 1 ? '' : 'S'}</b></>
          ) : null}
          {' '}· {dn} HECHAS · {activeCtx.groups.length} GRUPO{activeCtx.groups.length === 1 ? '' : 'S'} · {ctxPages.length} PÁGINA{ctxPages.length === 1 ? '' : 'S'}
        </p>
      </header>
    );
  }

  return null;
};
