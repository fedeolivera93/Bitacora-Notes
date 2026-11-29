import React, { useState, useRef, useEffect } from 'react';
import {
  GripVertical,
  ArrowRight,
  PencilLine,
  Trash2,
  Check,
  Zap,
  FolderInput,
} from 'lucide-react';
import { TaskItem, ContextItem, SlotType, SLOT_LBL } from '../types';

interface TaskRowProps {
  task: TaskItem;
  context?: ContextItem;
  availableContexts?: ContextItem[];
  isFocused: boolean;
  showCtxTag?: boolean;
  showSlotTag?: boolean;
  showSlotArrow?: boolean;
  isNew?: boolean;
  isDragging?: boolean;
  onToggle: (id: string) => void;
  onFocus: (id: string) => void;
  onMoveSlot: (id: string) => void;
  onUpdate: (id: string, text: string, note: string, slot: SlotType, urgent: boolean) => void;
  onDelete: (id: string) => void;
  onSendToContext?: (id: string, targetCtxId: string) => void;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragEnd: () => void;
  onDragOverTask: (e: React.DragEvent, id: string) => void;
  onDropOnTask: (e: React.DragEvent, id: string, position?: 'before' | 'after') => void;
}

export function renderTextWithLinks(text: string) {
  if (!text) return null;
  const URL_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
  const parts = text.split(URL_REGEX);
  return parts.map((part, i) => {
    if (part.match(URL_REGEX)) {
      const href = part.startsWith('http://') || part.startsWith('https://') ? part : `https://${part}`;
      return (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="link-anchor"
          onClick={(e) => e.stopPropagation()}
        >
          {part}
        </a>
      );
    }
    return part;
  });
}

function renderInlineCodeAndLinks(text: string, keyPrefix: string) {
  const inlineCodeRegex = /`([^`]+)`/g;
  const segments: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = inlineCodeRegex.exec(text)) !== null) {
    const before = text.slice(lastIdx, match.index);
    if (before) {
      segments.push(renderTextWithLinks(before));
    }
    segments.push(
      <code key={`${keyPrefix}-ic-${match.index}`} className="task-inline-code">
        {match[1]}
      </code>
    );
    lastIdx = match.index + match[0].length;
  }

  const rest = text.slice(lastIdx);
  if (rest) {
    segments.push(renderTextWithLinks(rest));
  }

  return <span key={keyPrefix}>{segments}</span>;
}

export function renderFormattedNote(text: string) {
  if (!text) return null;

  const codeBlockRegex = /```([a-z0-9_-]*)\n?([\s\S]*?)```/gi;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    const precedingText = text.slice(lastIndex, match.index);
    if (precedingText) {
      parts.push(renderInlineCodeAndLinks(precedingText, `txt-${lastIndex}`));
    }

    const lang = match[1];
    const code = match[2];
    parts.push(
      <pre key={`code-${match.index}`} className="task-code-block">
        {lang && <span className="task-code-lang">{lang.toUpperCase()}</span>}
        <code>{code}</code>
      </pre>
    );

    lastIndex = match.index + match[0].length;
  }

  const remaining = text.slice(lastIndex);
  if (remaining) {
    parts.push(renderInlineCodeAndLinks(remaining, `txt-${lastIndex}`));
  }

  return parts;
}

export const TaskRow: React.FC<TaskRowProps> = ({
  task,
  context,
  availableContexts,
  isFocused,
  showCtxTag = false,
  showSlotTag = false,
  showSlotArrow = true,
  isNew = false,
  isDragging = false,
  onToggle,
  onFocus,
  onMoveSlot,
  onUpdate,
  onDelete,
  onSendToContext,
  onDragStart,
  onDragEnd,
  onDragOverTask,
  onDropOnTask,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(task.text);
  const [editNote, setEditNote] = useState(task.note || '');
  const [editSlot, setEditSlot] = useState<SlotType>(task.slot);
  const [editUrgent, setEditUrgent] = useState(task.urgent);
  const [dropIndicator, setDropIndicator] = useState<'drop-b' | 'drop-a' | null>(null);

  const editInputRef = useRef<HTMLInputElement>(null);
  const editNoteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing) {
      setEditText(task.text);
      setEditNote(task.note || '');
      setEditSlot(task.slot);
      setEditUrgent(task.urgent);
      setTimeout(() => {
        editInputRef.current?.focus();
      }, 30);
    }
  }, [isEditing, task]);

  const handleSaveEdit = () => {
    const trimmed = editText.trim();
    if (trimmed) {
      onUpdate(task.id, trimmed, editNote.trim(), editSlot, editUrgent);
    }
    setIsEditing(false);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <li className="task editing" data-id={task.id}>
        <div className="ed">
          <input
            ref={editInputRef}
            className="ed-in"
            value={editText}
            placeholder="Título de la nota…"
            maxLength={200}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveEdit();
              } else if (e.key === 'Escape') {
                handleCancelEdit();
              }
            }}
          />
          <textarea
            ref={editNoteRef}
            className="ed-note"
            rows={3}
            placeholder="Descripción (opcional)…"
            value={editNote}
            onChange={(e) => setEditNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                handleCancelEdit();
              }
            }}
          />
          <div className="ed-opts">
            <span className="slots">
              <button
                type="button"
                className={`opt ${editSlot === 'hoy' ? 'on' : ''}`}
                onClick={() => setEditSlot('hoy')}
              >
                HOY
              </button>
              <button
                type="button"
                className={`opt ${editSlot === 'manana' ? 'on' : ''}`}
                onClick={() => setEditSlot('manana')}
              >
                MAÑANA
              </button>
              <button
                type="button"
                className={`opt ${editSlot === 'despues' ? 'on' : ''}`}
                onClick={() => setEditSlot('despues')}
              >
                ALGÚN DÍA
              </button>
            </span>

            <button
              type="button"
              className={`opt urg ${editUrgent ? 'on' : ''}`}
              onClick={() => setEditUrgent(!editUrgent)}
            >
              <Zap size={11} />
              URGENTE
            </button>

            <span className="sp" />

            <button
              type="button"
              className="opt save"
              onClick={handleSaveEdit}
            >
              <Check size={11} />
              GUARDAR
            </button>
            <button
              type="button"
              className="opt"
              onClick={handleCancelEdit}
            >
              CANCELAR
            </button>
          </div>
        </div>
      </li>
    );
  }

  const nextSlotLabel =
    task.slot === 'hoy' ? 'MAÑANA' : task.slot === 'manana' ? 'ALGÚN DÍA' : 'HOY';

  return (
    <li
      className={`task ${task.done ? 'done' : ''} ${task.urgent && !task.done ? 'urg' : ''} ${isNew ? 'new' : ''} ${isDragging ? 'dragging' : ''} ${dropIndicator || ''}`}
      data-id={task.id}
      draggable={!task.done}
      onDragStart={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('input') || target.closest('select') || target.closest('textarea') || target.closest('a')) {
          e.preventDefault();
          return;
        }
        try {
          e.dataTransfer.setData('text/plain', task.id);
          e.dataTransfer.setData('application/x-bitacora-task', task.id);
          e.dataTransfer.effectAllowed = 'move';
        } catch (_) {}
        onDragStart(e, task.id);
      }}
      onDragEnd={() => {
        setDropIndicator(null);
        onDragEnd();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          e.dataTransfer.dropEffect = 'move';
        } catch (_) {}
        const r = e.currentTarget.getBoundingClientRect();
        const pos = e.clientY < r.top + r.height / 2 ? 'drop-b' : 'drop-a';
        setDropIndicator(pos);
        onDragOverTask(e, task.id);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDropIndicator(null);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const pos = dropIndicator === 'drop-b' ? 'before' : 'after';
        setDropIndicator(null);
        onDropOnTask(e, task.id, pos);
      }}
    >
      <span className="drag" title="Arrastra para reordenar o cambiar de lista">
        <GripVertical size={13} />
      </span>

      <button
        type="button"
        className="chk"
        onClick={() => onToggle(task.id)}
        aria-label="Completar tarea"
      >
        <svg viewBox="0 0 12 10">
          <path d="M1.5 5.5 4.5 8.5 10.5 1.5" pathLength="1" />
        </svg>
      </button>

      <div className="txt">
        <span className="t">{renderTextWithLinks(task.text)}</span>
        <span className="mt">
          {showCtxTag && context && (
            <span
              className="tag cx"
              style={{ '--c': context.color } as React.CSSProperties}
            >
              {context.name.toUpperCase()}
            </span>
          )}
          {showSlotTag && !task.done && (
            <span className="tag">{SLOT_LBL[task.slot]}</span>
          )}
          {task.urgent && !task.done && <span className="tag ugt">URGENTE</span>}
          {task.stale && !task.done && <span className="tag od">DE AYER</span>}
          {task.done && <span className="tag ok">HECHA</span>}
        </span>

        {task.note && !task.done && (
          <div className="task-desc">
            {renderFormattedNote(task.note)}
          </div>
        )}
      </div>

      <span className="acts">
        {onSendToContext && availableContexts && availableContexts.length > 0 && !task.done && (
          <div className="send-ctx" title="Enviar a contexto">
            <span className="send-ctx-lbl">
              <FolderInput size={12} />
              <span>A CONTEXTO</span>
            </span>
            <select
              aria-label="Enviar a contexto"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  onSendToContext(task.id, e.target.value);
                }
              }}
            >
              <option value="" disabled>
                Enviar a…
              </option>
              {availableContexts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        )}

        {!task.done && showSlotArrow && (
          <button
            type="button"
            className="a"
            onClick={() => onMoveSlot(task.id)}
            title={`Mover a ${nextSlotLabel}`}
          >
            <ArrowRight size={15} />
          </button>
        )}
        <button
          type="button"
          className="a"
          onClick={() => setIsEditing(true)}
          title="Editar"
        >
          <PencilLine size={15} />
        </button>
        <button
          type="button"
          className="a"
          data-action="del"
          onClick={() => onDelete(task.id)}
          title="Eliminar"
        >
          <Trash2 size={15} />
        </button>
      </span>
    </li>
  );
};
