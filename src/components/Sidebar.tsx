import React, { useState, useRef, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import { BitacoraState } from '../types';
import { Settings, Trash2, ChevronLeft, ChevronRight, GripVertical } from 'lucide-react';

interface SidebarProps {
  state: BitacoraState;
  currentView: string;
  onSelectView: (view: string) => void;
  onAddContext: (name: string) => void;
  onReorderContexts: (sourceId: string, targetId: string, position: 'before' | 'after') => void;
  user: User | null;
  isGuest: boolean;
  onLoginClick: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  state,
  currentView,
  onSelectView,
  onAddContext,
  onReorderContexts,
  user,
  isGuest,
  onLoginClick,
  onOpenSettings,
}) => {
  const [isAddingCtx, setIsAddingCtx] = useState(false);
  const [newCtxName, setNewCtxName] = useState('');
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [draggingCtxId, setDraggingCtxId] = useState<string | null>(null);
  const [touchDraggingCtxId, setTouchDraggingCtxId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{ id: string; pos: 'before' | 'after' } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const navListRef = useRef<HTMLUListElement>(null);
  const draggingCtxIdRef = useRef<string | null>(null);
  const dropIndicatorRef = useRef<{ id: string; pos: 'before' | 'after' } | null>(null);
  const onReorderContextsRef = useRef(onReorderContexts);
  onReorderContextsRef.current = onReorderContexts;

  const justTouchReorderedRef = useRef(false);
  const touchSessionRef = useRef<{
    ctxId: string;
    startX: number;
    startY: number;
    active: boolean;
    timer: ReturnType<typeof setTimeout> | null;
    cleanup?: () => void;
  } | null>(null);

  const myNotesCount = state.tasks.filter((t) => !t.done && !t.ctx).length;
  const trashCount = state.trash?.length || 0;

  const isHorizontalNav = useCallback(() => {
    const el = navListRef.current;
    if (!el) return false;
    return window.getComputedStyle(el).flexDirection === 'row';
  }, []);

  const updateDropIndicator = useCallback((next: { id: string; pos: 'before' | 'after' } | null) => {
    dropIndicatorRef.current = next;
    setDropIndicator((prev) => {
      if (prev?.id === next?.id && prev?.pos === next?.pos) return prev;
      return next;
    });
  }, []);

  const checkScroll = useCallback(() => {
    const el = navListRef.current;
    if (!el) return;
    const leftOverflow = el.scrollLeft > 6;
    const rightOverflow = el.scrollWidth - el.clientWidth - el.scrollLeft > 6;
    setCanScrollLeft(leftOverflow);
    setCanScrollRight(rightOverflow);
  }, []);

  useEffect(() => {
    const el = navListRef.current;
    if (!el) return;

    const rafId = requestAnimationFrame(checkScroll);

    const ro = new ResizeObserver(() => {
      requestAnimationFrame(checkScroll);
    });
    ro.observe(el);
    window.addEventListener('resize', checkScroll);

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', checkScroll);
      el.removeEventListener('wheel', handleWheel);
    };
  }, [checkScroll, state.ctx.length, isAddingCtx, currentView, myNotesCount, trashCount]);

  useEffect(() => {
    if (isAddingCtx && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [isAddingCtx]);

  useEffect(() => {
    return () => {
      if (touchSessionRef.current?.timer) {
        clearTimeout(touchSessionRef.current.timer);
      }
      touchSessionRef.current?.cleanup?.();
      touchSessionRef.current = null;
    };
  }, []);

  const handleScrollDirection = (direction: 'left' | 'right') => {
    const el = navListRef.current;
    if (!el) return;
    const step = Math.max(140, Math.round(el.clientWidth * 0.6));
    el.scrollBy({
      left: direction === 'right' ? step : -step,
      behavior: 'smooth',
    });
  };

  const handleNavItemClick = (view: string, e: React.MouseEvent<HTMLLIElement>) => {
    if (justTouchReorderedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onSelectView(view);
    const listEl = navListRef.current;
    if (listEl && listEl.scrollWidth > listEl.clientWidth) {
      e.currentTarget.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  };

  const handleCommitNewCtx = () => {
    const val = newCtxName.trim();
    if (val) {
      onAddContext(val);
    }
    setNewCtxName('');
    setIsAddingCtx(false);
  };

  // HTML5 Drag & Drop handlers for Context items
  const handleCtxDragStart = (e: React.DragEvent<HTMLLIElement>, ctxId: string) => {
    if (state.ctx.length <= 1) {
      e.preventDefault();
      return;
    }
    draggingCtxIdRef.current = ctxId;
    setDraggingCtxId(ctxId);
    try {
      e.dataTransfer.setData('application/x-bitacora-ctx', ctxId);
      e.dataTransfer.setData('text/plain', ctxId);
      e.dataTransfer.effectAllowed = 'move';
    } catch (_) {}
  };

  const handleCtxDragOver = (e: React.DragEvent<HTMLLIElement>, targetCtxId: string) => {
    const hasCtxType =
      Boolean(draggingCtxIdRef.current) ||
      Array.from(e.dataTransfer?.types || []).includes('application/x-bitacora-ctx');
    if (!hasCtxType) return;

    e.preventDefault();
    e.stopPropagation();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch (_) {}

    if (draggingCtxIdRef.current === targetCtxId) {
      updateDropIndicator(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const pos: 'before' | 'after' = isHorizontalNav()
      ? e.clientX < rect.left + rect.width / 2
        ? 'before'
        : 'after'
      : e.clientY < rect.top + rect.height / 2
      ? 'before'
      : 'after';

    updateDropIndicator({ id: targetCtxId, pos });
  };

  const handleCtxDragLeave = (e: React.DragEvent<HTMLLIElement>, targetCtxId: string) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node) && dropIndicatorRef.current?.id === targetCtxId) {
      updateDropIndicator(null);
    }
  };

  const handleCtxDrop = (e: React.DragEvent<HTMLLIElement>, targetCtxId: string) => {
    const dataCtxId = e.dataTransfer?.getData('application/x-bitacora-ctx');
    const sourceId = dataCtxId || draggingCtxIdRef.current;
    if (!sourceId) return;

    e.preventDefault();
    e.stopPropagation();

    const pos =
      dropIndicatorRef.current?.id === targetCtxId
        ? dropIndicatorRef.current.pos
        : (() => {
            const rect = e.currentTarget.getBoundingClientRect();
            return isHorizontalNav()
              ? e.clientX < rect.left + rect.width / 2
                ? 'before'
                : 'after'
              : e.clientY < rect.top + rect.height / 2
              ? 'before'
              : 'after';
          })();

    draggingCtxIdRef.current = null;
    setDraggingCtxId(null);
    updateDropIndicator(null);

    if (sourceId !== targetCtxId) {
      onReorderContexts(sourceId, targetCtxId, pos);
    }
  };

  const handleCtxDragEnd = () => {
    draggingCtxIdRef.current = null;
    setDraggingCtxId(null);
    updateDropIndicator(null);
  };

  // Touch long-press drag & drop for mobile / tablet
  const handleCtxTouchStart = (e: React.TouchEvent<HTMLLIElement>, ctxId: string) => {
    if (e.touches.length !== 1 || state.ctx.length <= 1) return;

    if (touchSessionRef.current?.timer) {
      clearTimeout(touchSessionRef.current.timer);
    }
    touchSessionRef.current?.cleanup?.();

    const touch = e.touches[0];
    const session: NonNullable<typeof touchSessionRef.current> = {
      ctxId,
      startX: touch.clientX,
      startY: touch.clientY,
      active: false,
      timer: null,
    };

    const cleanupListeners = () => {
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
    };
    session.cleanup = cleanupListeners;

    const onWindowTouchMove = (ev: TouchEvent) => {
      const cur = touchSessionRef.current;
      if (!cur || ev.touches.length === 0) return;
      const t = ev.touches[0];

      if (!cur.active) {
        const dist = Math.hypot(t.clientX - cur.startX, t.clientY - cur.startY);
        if (dist > 8) {
          if (cur.timer) clearTimeout(cur.timer);
          cur.cleanup?.();
          touchSessionRef.current = null;
        }
        return;
      }

      ev.preventDefault();

      // Auto-scroll horizontal nav near edges while dragging
      const listEl = navListRef.current;
      if (listEl && isHorizontalNav()) {
        const listRect = listEl.getBoundingClientRect();
        if (t.clientX < listRect.left + 36) {
          listEl.scrollLeft -= 8;
        } else if (t.clientX > listRect.right - 36) {
          listEl.scrollLeft += 8;
        }
      }

      const hit = document.elementFromPoint(t.clientX, t.clientY)?.closest('[data-ctx-id]') as HTMLElement | null;
      const targetId = hit?.getAttribute('data-ctx-id');
      if (!hit || !targetId || targetId === cur.ctxId) {
        updateDropIndicator(null);
        return;
      }

      const rect = hit.getBoundingClientRect();
      const pos: 'before' | 'after' = isHorizontalNav()
        ? t.clientX < rect.left + rect.width / 2
          ? 'before'
          : 'after'
        : t.clientY < rect.top + rect.height / 2
        ? 'before'
        : 'after';

      updateDropIndicator({ id: targetId, pos });
    };

    const onWindowTouchEnd = () => {
      const cur = touchSessionRef.current;
      if (!cur) return;
      if (cur.timer) clearTimeout(cur.timer);
      cur.cleanup?.();
      touchSessionRef.current = null;

      if (cur.active) {
        justTouchReorderedRef.current = true;
        setTimeout(() => {
          justTouchReorderedRef.current = false;
        }, 320);

        const indicator = dropIndicatorRef.current;
        if (indicator && indicator.id !== cur.ctxId) {
          onReorderContextsRef.current(cur.ctxId, indicator.id, indicator.pos);
        }
      }

      draggingCtxIdRef.current = null;
      setDraggingCtxId(null);
      setTouchDraggingCtxId(null);
      updateDropIndicator(null);
    };

    session.timer = setTimeout(() => {
      const cur = touchSessionRef.current;
      if (!cur || cur !== session) return;
      cur.active = true;
      draggingCtxIdRef.current = ctxId;
      setDraggingCtxId(ctxId);
      setTouchDraggingCtxId(ctxId);
      try {
        navigator.vibrate?.(18);
      } catch (_) {}
    }, 320);

    touchSessionRef.current = session;
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowTouchEnd);
    window.addEventListener('touchcancel', onWindowTouchEnd);
  };

  // Keyboard navigation & Alt+Arrow reordering
  const handleCtxKeyDown = (e: React.KeyboardEvent<HTMLLIElement>, ctxId: string, index: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectView(ctxId);
      return;
    }
    if (e.altKey) {
      const moveEarlier = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
      const moveLater = e.key === 'ArrowDown' || e.key === 'ArrowRight';
      if (moveEarlier && index > 0) {
        e.preventDefault();
        onReorderContexts(ctxId, state.ctx[index - 1].id, 'before');
      } else if (moveLater && index < state.ctx.length - 1) {
        e.preventDefault();
        onReorderContexts(ctxId, state.ctx[index + 1].id, 'after');
      }
    }
  };

  return (
    <aside className="side">
      <div className="side-top-bar">
        <div className="brand" onClick={() => onSelectView('today')} style={{ cursor: 'pointer' }}>
          <span className="mono-mark">B</span>
          <div>
            <span className="b-name">Bitácora</span>
            <span className="b-sub">CUADERNO DE TRABAJO</span>
          </div>
        </div>
      </div>

      <nav className="nav">
        <div
          className={`nav-scroll-hint left ${canScrollLeft ? 'visible' : ''}`}
          aria-hidden={!canScrollLeft}
        >
          <button
            type="button"
            className="nav-scroll-arrow"
            onClick={() => handleScrollDirection('left')}
            tabIndex={canScrollLeft ? 0 : -1}
            title="Deslizar hacia la izquierda"
            aria-label="Deslizar navegación hacia la izquierda"
          >
            <ChevronLeft size={15} />
          </button>
        </div>

        <ul id="nav" ref={navListRef} onScroll={checkScroll}>
          <li
            className={`nav-it ${currentView === 'today' ? 'on' : ''}`}
            onClick={(e) => handleNavItemClick('today', e)}
          >
            <span className="nm">Mis notas</span>
            <span className="ct">{myNotesCount || ''}</span>
          </li>

          <li className="nl">CONTEXTOS</li>

          {state.ctx.map((c, idx) => {
            const count = state.tasks.filter((t) => !t.done && t.ctx === c.id && !t.groupId).length;
            const isDragging = draggingCtxId === c.id;
            const isTouchActive = touchDraggingCtxId === c.id;
            const dropClass =
              dropIndicator?.id === c.id
                ? dropIndicator.pos === 'before'
                  ? 'ctx-drop-before'
                  : 'ctx-drop-after'
                : '';

            return (
              <li
                key={c.id}
                data-ctx-id={c.id}
                tabIndex={0}
                draggable={!isAddingCtx && state.ctx.length > 1}
                title={state.ctx.length > 1 ? `${c.name} · Arrastra para reordenar` : c.name}
                aria-label={`Contexto ${c.name}${state.ctx.length > 1 ? ', usa Alt y flechas para reordenar' : ''}`}
                className={`nav-it ctx-it ${currentView === c.id ? 'on' : ''} ${isDragging ? 'ctx-dragging' : ''} ${isTouchActive ? 'ctx-touch-active' : ''} ${dropClass}`}
                onClick={(e) => handleNavItemClick(c.id, e)}
                onKeyDown={(e) => handleCtxKeyDown(e, c.id, idx)}
                onDragStart={(e) => handleCtxDragStart(e, c.id)}
                onDragOver={(e) => handleCtxDragOver(e, c.id)}
                onDragLeave={(e) => handleCtxDragLeave(e, c.id)}
                onDrop={(e) => handleCtxDrop(e, c.id)}
                onDragEnd={handleCtxDragEnd}
                onTouchStart={(e) => handleCtxTouchStart(e, c.id)}
              >
                {state.ctx.length > 1 && (
                  <span className="ctx-drag" aria-hidden="true">
                    <GripVertical size={12} />
                  </span>
                )}
                <span className="sw" style={{ '--c': c.color } as React.CSSProperties} />
                <span className="nm">{c.name}</span>
                <span className="ct">{count || ''}</span>
              </li>
            );
          })}

          {isAddingCtx ? (
            <li className="newc-in">
              <input
                ref={inputRef}
                id="newctx-in"
                placeholder="Nombre del contexto"
                maxLength={24}
                value={newCtxName}
                onChange={(e) => setNewCtxName(e.target.value)}
                onBlur={handleCommitNewCtx}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCommitNewCtx();
                  } else if (e.key === 'Escape') {
                    setNewCtxName('');
                    setIsAddingCtx(false);
                  }
                }}
              />
            </li>
          ) : (
            <li className="newc">
              <button type="button" onClick={() => setIsAddingCtx(true)}>
                + AÑADIR CONTEXTO
              </button>
            </li>
          )}

          <li className="nl">SISTEMA</li>

          <li
            className={`nav-it ${currentView === 'trash' ? 'on' : ''}`}
            onClick={(e) => handleNavItemClick('trash', e)}
          >
            <span className="nm" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <Trash2 size={13} style={{ opacity: 0.75 }} />
              <span>Papelera</span>
            </span>
            <span className="ct">{trashCount || ''}</span>
          </li>
        </ul>

        <div
          className={`nav-scroll-hint right ${canScrollRight ? 'visible' : ''}`}
          aria-hidden={!canScrollRight}
        >
          <button
            type="button"
            className="nav-scroll-arrow"
            onClick={() => handleScrollDirection('right')}
            tabIndex={canScrollRight ? 0 : -1}
            title="Deslizar hacia la derecha"
            aria-label="Deslizar navegación hacia la derecha"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </nav>

      {/* User panel */}
      {user ? (
        <div className="user-panel">
          <div className="user-row">
            <div className="user-identity">
              <div className="user-avatar" title={user.email || user.displayName || 'Usuario'}>
                {user.photoURL ? (
                  <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
                ) : (
                  (user.displayName || user.email || 'U')[0].toUpperCase()
                )}
              </div>
              <div className="user-meta">
                <span className="user-name">{user.displayName || 'Usuario'}</span>
                <span className="user-email">{user.email || ''}</span>
              </div>
            </div>
            <button
              type="button"
              className="btn-settings-trigger"
              onClick={onOpenSettings}
              title="Ajustes y configuración del cuaderno"
            >
              <Settings size={14} />
              <span>Ajustes</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="user-panel">
          <div className="user-row guest-row">
            <button
              type="button"
              className="opt save btn-login-panel"
              onClick={onLoginClick}
            >
              ENTRAR CON GOOGLE
            </button>
            <button
              type="button"
              className="btn-settings-trigger guest"
              onClick={onOpenSettings}
              title="Ajustes del cuaderno"
            >
              <Settings size={13} />
              <span>Ajustes</span>
            </button>
          </div>
        </div>
      )}

      {/* Side Foot */}
      <div className="side-foot">
        {user ? (
          <p>
            CONECTADO CON GOOGLE<br />
            GUARDADO EN TU CUENTA EN LA NUBE<br />
            SINCRONIZADO EN TUS DISPOSITIVOS
          </p>
        ) : (
          <p>
            GUARDADO EN ESTE NAVEGADOR<br />
            DATOS LOCALES · SIN SINCRONIZACIÓN<br />
            SE PIERDEN SI BORRAS EL HISTORIAL
          </p>
        )}
      </div>
    </aside>
  );
};
