import React, { useState, useRef } from 'react';
import { CornerDownLeft, Zap } from 'lucide-react';
import { ContextItem, SlotType } from '../types';

interface AddTaskFormProps {
  contexts: ContextItem[];
  defaultCtxId?: string | null;
  showCtxSelect?: boolean;
  hideSlotSelect?: boolean;
  placeholder?: string;
  onAddTask: (text: string, note: string, ctxId: string | null, slot: SlotType, urgent: boolean) => void;
}

export const AddTaskForm: React.FC<AddTaskFormProps> = ({
  contexts,
  defaultCtxId,
  showCtxSelect = false,
  hideSlotSelect = false,
  placeholder = '¿Qué hay que hacer?',
  onAddTask,
}) => {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [showDetail, setShowDetail] = useState(false);
  const [slot, setSlot] = useState<SlotType>('hoy');
  const [urgent, setUrgent] = useState(false);
  const [selectedCtx, setSelectedCtx] = useState(defaultCtxId || '');
  const inputRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  // Sync selectedCtx when defaultCtxId changes
  React.useEffect(() => {
    setSelectedCtx(defaultCtxId || '');
  }, [defaultCtxId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    const finalCtx = showCtxSelect
      ? contexts.some((c) => c.id === selectedCtx)
        ? selectedCtx
        : null
      : defaultCtxId || null;
    onAddTask(trimmed, note.trim(), finalCtx, slot, urgent);
    setText('');
    setNote('');
    setShowDetail(false);
    inputRef.current?.focus();
  };

  return (
    <form className="add" onSubmit={handleSubmit}>
      <div className="add-row">
        <input
          ref={inputRef}
          className="add-in"
          placeholder={placeholder}
          maxLength={200}
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="add-go" title="Añadir">
          <CornerDownLeft size={16} />
        </button>
      </div>

      {showDetail && (
        <div className="add-detail-box">
          <textarea
            ref={noteRef}
            className="add-detail-in"
            rows={3}
            placeholder="Descripción (opcional)…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}

      <div className="add-opts">
        {showCtxSelect && contexts.length > 0 && (
          <select
            className="sel"
            value={selectedCtx}
            onChange={(e) => setSelectedCtx(e.target.value)}
            title="Contexto"
          >
            <option value="">MIS NOTAS (GENERAL)</option>
            {contexts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name.toUpperCase()}
              </option>
            ))}
          </select>
        )}

        {!hideSlotSelect && (
          <span className="slots">
            <button
              type="button"
              className={`opt ${slot === 'hoy' ? 'on' : ''}`}
              onClick={() => setSlot('hoy')}
            >
              HOY
            </button>
            <button
              type="button"
              className={`opt ${slot === 'manana' ? 'on' : ''}`}
              onClick={() => setSlot('manana')}
            >
              MAÑANA
            </button>
            <button
              type="button"
              className={`opt ${slot === 'despues' ? 'on' : ''}`}
              onClick={() => setSlot('despues')}
            >
              ALGÚN DÍA
            </button>
          </span>
        )}

        <button
          type="button"
          className={`opt urg ${urgent ? 'on' : ''}`}
          onClick={() => setUrgent(!urgent)}
        >
          <Zap size={11} />
          URGENTE
        </button>

        <button
          type="button"
          className={`opt ${showDetail ? 'on' : ''}`}
          onClick={() => {
            setShowDetail(!showDetail);
            if (!showDetail) {
              setTimeout(() => noteRef.current?.focus(), 50);
            }
          }}
          title="Añadir descripción a la nota"
        >
          {showDetail ? 'MENOS' : '+ DESCRIPCIÓN'}
        </button>

        <span className="hint">ENTER AÑADE</span>
      </div>
    </form>
  );
};
