import React, { useState } from 'react';
import { PageItem, fmtUp } from '../types';
import { FileText, Trash2, Copy, Check, ArrowUpRight, Table } from 'lucide-react';

interface PageCardProps {
  page: PageItem;
  groupName?: string | null;
  onOpen: (page: PageItem) => void;
  onDelete: (id: string) => void;
}

export const PageCard: React.FC<PageCardProps> = ({
  page,
  groupName,
  onOpen,
  onDelete,
}) => {
  const [copied, setCopied] = useState(false);

  // Extract plain text excerpt from HTML content with spaces between blocks
  const plainText = React.useMemo(() => {
    if (!page.content) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = page.content
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|blockquote|tr|td|th)>/gi, '</$1> ');
    return (tmp.textContent || '').replace(/\s+/g, ' ').trim();
  }, [page.content]);

  const hasTable = page.content.includes('<table');

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const textToCopy = `${page.title}\n\n${plainText}`;
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (_) {}
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete(page.id);
  };

  return (
    <div
      className="page-card"
      onClick={() => onOpen(page)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(page);
        }
      }}
    >
      <div className="page-card-header">
        <div className="page-card-head-main">
          <div className="page-card-icon">
            <FileText size={13} />
          </div>
          <div className="page-card-title-wrap">
            <span className="page-card-title">{page.title || 'Sin título'}</span>
            {groupName && (
              <span className="page-card-group-tag">
                {groupName}
              </span>
            )}
          </div>
        </div>
        <div className="page-card-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="page-card-act"
            onClick={handleCopy}
            title="Copiar texto de la página"
          >
            {copied ? <Check size={11} className="text-green-500" /> : <Copy size={11} />}
          </button>
          <button
            type="button"
            className="page-card-act danger"
            onClick={handleDelete}
            title="Eliminar página"
          >
            <Trash2 size={11} />
          </button>
          <button
            type="button"
            className="page-card-act open"
            onClick={() => onOpen(page)}
            title="Abrir página"
          >
            <ArrowUpRight size={12} />
          </button>
        </div>
      </div>

      {plainText ? (
        <p className="page-card-excerpt">{plainText.slice(0, 160)}{plainText.length > 160 ? '…' : ''}</p>
      ) : (
        <p className="page-card-empty-hint">Página vacía. Haz clic para comenzar a redactar.</p>
      )}

      <div className="page-card-footer">
        <span className="page-card-meta">
          MODIFICADO: {fmtUp(page.updatedAt || Date.now())}
        </span>
        <div className="flex items-center gap-1.5">
          {hasTable && (
            <span className="page-card-code-badge" title="Contiene tablas de datos">
              <Table size={10} />
              <span>TABLA</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
