import React, { useState, useMemo } from 'react';
import {
  Trash2,
  RotateCcw,
  FileText,
  CheckSquare,
  Search,
  AlertTriangle,
  Folder,
  Layers,
  Clock,
  Info,
} from 'lucide-react';
import {
  TrashItem,
  BitacoraState,
  SLOT_LBL,
  fmtUp,
} from '../types';

interface TrashViewProps {
  state: BitacoraState;
  onRestoreItem: (trashId: string) => void;
  onPermanentDeleteItem: (trashId: string) => void;
  onEmptyTrash: () => void;
}

type TrashFilterType = 'all' | 'tasks' | 'pages';

export const TrashView: React.FC<TrashViewProps> = ({
  state,
  onRestoreItem,
  onPermanentDeleteItem,
  onEmptyTrash,
}) => {
  const [filterType, setFilterType] = useState<TrashFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [itemToDeletePermanently, setItemToDeletePermanently] = useState<TrashItem | null>(null);

  const trashItems = state.trash || [];

  // Helper to extract plain text excerpt from HTML content
  const extractPlainText = (html: string) => {
    if (!html) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.innerText.replace(/\s+/g, ' ').trim();
  };

  // Days remaining calculation
  const getDaysRemaining = (deletedAt: number) => {
    const elapsedMs = Date.now() - deletedAt;
    const remainingDays = 15 - Math.floor(elapsedMs / 864e5);
    return Math.max(1, remainingDays);
  };

  // Find context info
  const getContextInfo = (ctxId?: string | null) => {
    if (!ctxId) return null;
    return state.ctx.find((c) => c.id === ctxId) || null;
  };

  // Find group info
  const getGroupInfo = (ctxId?: string | null, groupId?: string | null) => {
    if (!ctxId || !groupId) return null;
    const ctx = state.ctx.find((c) => c.id === ctxId);
    if (!ctx) return null;
    return ctx.groups.find((g) => g.id === groupId) || null;
  };

  // Filtered trash items
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trashItems.filter((item) => {
      // Filter by type
      if (filterType === 'tasks' && item.type !== 'task') return false;
      if (filterType === 'pages' && item.type !== 'page') return false;

      // Filter by search query
      if (q) {
        if (item.type === 'task' && item.task) {
          const textMatch = (item.task.text || '').toLowerCase().includes(q);
          const noteMatch = (item.task.note || '').toLowerCase().includes(q);
          if (!textMatch && !noteMatch) return false;
        } else if (item.type === 'page' && item.page) {
          const titleMatch = (item.page.title || '').toLowerCase().includes(q);
          const contentMatch = (item.page.content || '').toLowerCase().includes(q);
          if (!titleMatch && !contentMatch) return false;
        }
      }
      return true;
    });
  }, [trashItems, filterType, searchQuery]);

  const taskCount = trashItems.filter((i) => i.type === 'task').length;
  const pageCount = trashItems.filter((i) => i.type === 'page').length;

  return (
    <div className="trash-view-container">
      {/* Information Header & Actions */}
      <div className="trash-banner">
        <div className="trash-banner-info">
          <Info size={15} className="trash-banner-icon" />
          <p className="trash-banner-text">
            <strong>Retención por 15 días:</strong> Las notas y páginas eliminadas se conservan aquí durante 15 días antes de borrarse definitivamente. Puedes restablecer cualquier elemento a su contexto y grupo original. Las notas completadas se archivan aquí tras 3 días.
          </p>
        </div>

        {trashItems.length > 0 && (
          <div className="trash-banner-actions">
            <button
              type="button"
              className="opt bad btn-empty-trash"
              onClick={() => setConfirmEmpty(true)}
              title="Borrar permanentemente todos los elementos de la papelera"
            >
              <Trash2 size={12} />
              <span>VACIAR PAPELERA ({trashItems.length})</span>
            </button>
          </div>
        )}
      </div>

      {/* Confirmation to Empty Trash */}
      {confirmEmpty && (
        <div className="warn" style={{ marginBottom: '18px' }}>
          <p>
            ¿Vaciar la papelera por completo? Se eliminarán definitivamente sus{' '}
            {trashItems.length} elementos. Esta acción no se puede deshacer.
          </p>
          <span>
            <button
              type="button"
              className="opt bad"
              onClick={() => {
                onEmptyTrash();
                setConfirmEmpty(false);
              }}
            >
              VACIAR DEFINITIVAMENTE
            </button>
            <button
              type="button"
              className="opt"
              onClick={() => setConfirmEmpty(false)}
            >
              CANCELAR
            </button>
          </span>
        </div>
      )}

      {/* Confirmation to Permanently Delete Single Item */}
      {itemToDeletePermanently && (
        <div className="warn" style={{ marginBottom: '18px' }}>
          <p>
            ¿Eliminar permanentemente{' '}
            {itemToDeletePermanently.type === 'page'
              ? `la página «${itemToDeletePermanently.page?.title || 'Sin título'}»`
              : `la nota «${itemToDeletePermanently.task?.text || ''}»`}
            ? No podrás recuperarla después.
          </p>
          <span>
            <button
              type="button"
              className="opt bad"
              onClick={() => {
                onPermanentDeleteItem(itemToDeletePermanently.id);
                setItemToDeletePermanently(null);
              }}
            >
              ELIMINAR AHORA
            </button>
            <button
              type="button"
              className="opt"
              onClick={() => setItemToDeletePermanently(null)}
            >
              CANCELAR
            </button>
          </span>
        </div>
      )}

      {/* Controls Bar: Filter Tabs & Local Search */}
      <div className="trash-controls-bar">
        <div className="trash-filter-tabs">
          <button
            type="button"
            className={`trash-tab ${filterType === 'all' ? 'active' : ''}`}
            onClick={() => setFilterType('all')}
          >
            TODOS ({trashItems.length})
          </button>
          <button
            type="button"
            className={`trash-tab ${filterType === 'tasks' ? 'active' : ''}`}
            onClick={() => setFilterType('tasks')}
          >
            NOTAS ({taskCount})
          </button>
          <button
            type="button"
            className={`trash-tab ${filterType === 'pages' ? 'active' : ''}`}
            onClick={() => setFilterType('pages')}
          >
            PÁGINAS ({pageCount})
          </button>
        </div>

        {trashItems.length > 0 && (
          <div className="trash-search-wrap">
            <Search size={12} className="trash-search-icon" />
            <input
              type="text"
              placeholder="Filtrar en papelera..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="trash-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="trash-search-clear"
                onClick={() => setSearchQuery('')}
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="trash-empty-state">
          <div className="trash-empty-icon-wrap">
            <Trash2 size={32} />
          </div>
          <h3 className="trash-empty-title">
            {trashItems.length === 0
              ? 'La papelera está vacía'
              : 'No se encontraron elementos con ese filtro'}
          </h3>
          <p className="trash-empty-desc">
            {trashItems.length === 0
              ? 'Las notas y páginas que elimines se conservarán aquí durante 15 días con opción a restablecerlas a su lugar original. Además, las notas completadas se archivan automáticamente tras 3 días.'
              : 'Prueba cambiando de pestaña o limpiando el texto de búsqueda.'}
          </p>
        </div>
      ) : (
        <div className="trash-items-grid">
          {filteredItems.map((item) => {
            const isPage = item.type === 'page';
            const task = item.task;
            const page = item.page;

            const ctxId = isPage ? page?.ctx : task?.ctx;
            const groupId = isPage ? page?.groupId : task?.groupId;
            const context = getContextInfo(ctxId);
            const group = getGroupInfo(ctxId, groupId);
            const daysLeft = getDaysRemaining(item.deletedAt);

            return (
              <div key={item.id} className="trash-card">
                {/* Top metadata row */}
                <div className="trash-card-top">
                  <div className="trash-card-tags">
                    <span className={`trash-type-badge ${isPage ? 'page' : 'task'}`}>
                      {isPage ? (
                        <>
                          <FileText size={10} />
                          <span>PÁGINA</span>
                        </>
                      ) : (
                        <>
                          <CheckSquare size={10} />
                          <span>NOTA</span>
                        </>
                      )}
                    </span>

                    {item.reason === 'completed_auto' ? (
                      <span className="trash-reason-badge completed" title="Tarea completada trasladada automáticamente tras 3 días">
                        COMPLETADA · ARCHIVADA
                      </span>
                    ) : (
                      <span className="trash-reason-badge deleted">
                        ELIMINADA
                      </span>
                    )}

                    <span className="trash-expiration-badge" title="Tiempo restante antes de borrarse definitivamente">
                      <Clock size={10} />
                      <span>{daysLeft === 1 ? 'Expira hoy' : `Expira en ${daysLeft} días`}</span>
                    </span>
                  </div>

                  <span className="trash-card-date">
                    {fmtUp(item.deletedAt)}
                  </span>
                </div>

                {/* Location indicator */}
                <div className="trash-card-location">
                  {context ? (
                    <span className="trash-location-tag">
                      <span className="sw" style={{ '--c': context.color } as React.CSSProperties} />
                      <span>{context.name}</span>
                    </span>
                  ) : (
                    <span className="trash-location-tag general">
                      <Layers size={10} />
                      <span>Mis notas (General)</span>
                    </span>
                  )}

                  {group && (
                    <span className="trash-location-group">
                      <Folder size={10} />
                      <span>{group.name}</span>
                    </span>
                  )}

                  {!isPage && task?.slot && (
                    <span className="trash-location-slot">
                      {SLOT_LBL[task.slot]}
                    </span>
                  )}
                </div>

                {/* Main Content Preview */}
                <div className="trash-card-body">
                  {isPage && page ? (
                    <>
                      <h4 className="trash-item-title">{page.title || 'Página sin título'}</h4>
                      <p className="trash-item-excerpt">
                        {extractPlainText(page.content) || '(Página sin contenido de texto)'}
                      </p>
                    </>
                  ) : task ? (
                    <>
                      <h4 className="trash-item-title">{task.text}</h4>
                      {task.note && (
                        <p className="trash-item-excerpt">
                          {task.note}
                        </p>
                      )}
                    </>
                  ) : null}
                </div>

                {/* Card Actions Footer */}
                <div className="trash-card-footer">
                  <button
                    type="button"
                    className="opt save trash-act-btn restore"
                    onClick={() => onRestoreItem(item.id)}
                    title="Restablecer a su ubicación original"
                  >
                    <RotateCcw size={12} />
                    <span>RESTABLECER</span>
                  </button>

                  <button
                    type="button"
                    className="opt bad trash-act-btn delete"
                    onClick={() => setItemToDeletePermanently(item)}
                    title="Eliminar permanentemente este elemento ahora"
                  >
                    <Trash2 size={12} />
                    <span>ELIMINAR DEFINITIVAMENTE</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
