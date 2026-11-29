import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Trash2,
  Copy,
  Check,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Quote,
  Minus,
  Folder,
  Table,
  Plus,
} from 'lucide-react';
import { PageItem, ContextItem, GroupItem, fmtUp } from '../types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const URL_TOKEN_REGEX = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
const MARKDOWN_LINK_OR_URL_REGEX =
  /(\[([^\]\n]+)\]\(((?:https?:\/\/|www\.)[^\s<>"')]+)\)|https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;

function normalizeLinkHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
    return trimmed;
  }
  if (/^www\./i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function splitTrailingUrlPunctuation(url: string): { cleanUrl: string; trailing: string } {
  let cleanUrl = url;
  let trailing = '';
  while (cleanUrl.length > 0 && /[.,;:!?)]$/.test(cleanUrl)) {
    const lastChar = cleanUrl[cleanUrl.length - 1];
    if (lastChar === ')') {
      const openCount = (cleanUrl.match(/\(/g) || []).length;
      const closeCount = (cleanUrl.match(/\)/g) || []).length;
      if (closeCount <= openCount) break;
    }
    trailing = lastChar + trailing;
    cleanUrl = cleanUrl.slice(0, -1);
  }
  return { cleanUrl, trailing };
}

function formatInlineTextWithLinks(text: string): string {
  if (!text) return '';
  let result = '';
  let lastIndex = 0;
  MARKDOWN_LINK_OR_URL_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = MARKDOWN_LINK_OR_URL_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(text.slice(lastIndex, match.index));
    }

    const fullMatch = match[0];
    const mdLabel = match[2];
    const mdUrl = match[3];

    if (mdLabel && mdUrl) {
      const safeHref = normalizeLinkHref(mdUrl);
      if (safeHref) {
        result += `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(mdLabel)}</a>`;
      } else {
        result += escapeHtml(fullMatch);
      }
    } else {
      const { cleanUrl, trailing } = splitTrailingUrlPunctuation(fullMatch);
      const safeHref = normalizeLinkHref(cleanUrl);
      if (safeHref) {
        result += `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanUrl)}</a>${escapeHtml(trailing)}`;
      } else {
        result += escapeHtml(fullMatch);
      }
    }

    lastIndex = MARKDOWN_LINK_OR_URL_REGEX.lastIndex;
  }

  if (lastIndex < text.length) {
    result += escapeHtml(text.slice(lastIndex));
  }
  return result;
}

function createLinkFragmentFromText(text: string): DocumentFragment | null {
  URL_TOKEN_REGEX.lastIndex = 0;
  if (!URL_TOKEN_REGEX.test(text)) return null;

  URL_TOKEN_REGEX.lastIndex = 0;
  const frag = document.createDocumentFragment();
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let hasLink = false;

  while ((match = URL_TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    const { cleanUrl, trailing } = splitTrailingUrlPunctuation(match[0]);
    const safeHref = normalizeLinkHref(cleanUrl);
    if (safeHref) {
      const anchor = document.createElement('a');
      anchor.href = safeHref;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = cleanUrl;
      frag.appendChild(anchor);
      if (trailing) {
        frag.appendChild(document.createTextNode(trailing));
      }
      hasLink = true;
    } else {
      frag.appendChild(document.createTextNode(match[0]));
    }

    lastIndex = URL_TOKEN_REGEX.lastIndex;
  }

  if (!hasLink) return null;

  if (lastIndex < text.length) {
    frag.appendChild(document.createTextNode(text.slice(lastIndex)));
  }

  return frag;
}

function linkifyDomTextNodes(root: HTMLElement): boolean {
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parentEl = node.parentElement;
      if (!parentEl || parentEl.closest('a')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue) {
        return NodeFilter.FILTER_SKIP;
      }
      URL_TOKEN_REGEX.lastIndex = 0;
      return URL_TOKEN_REGEX.test(node.nodeValue)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;
    },
  });

  let current = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

  let modified = false;
  textNodes.forEach((textNode) => {
    const val = textNode.nodeValue || '';
    const frag = createLinkFragmentFromText(val);
    if (frag && textNode.parentNode) {
      textNode.parentNode.replaceChild(frag, textNode);
      modified = true;
    }
  });

  return modified;
}

interface PageEditorModalProps {
  isOpen: boolean;
  page: PageItem | null;
  context: ContextItem | null;
  groups: GroupItem[];
  saveStatus?: 'saved' | 'saving' | 'error';
  saveCountdown?: number | null;
  onClose: () => void;
  onSave: (id: string, title: string, content: string, groupId: string | null) => void;
  onDelete: (id: string) => void;
}

// Parse plain text containing Markdown table or Tab-Separated Values (TSV from Excel / Google Sheets)
function parseTableFromPlainText(text: string): string | null {
  const trimmedText = text.trim();
  if (!trimmedText) return null;

  const lines = trimmedText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;

  // 1. Check for Markdown table: header row + separator row (e.g. |---|---|)
  const separatorIndex = lines.findIndex((l) => /^\|?[\s-:]+\|[\s-:|]+$/.test(l));
  if (separatorIndex > 0) {
    const rawHeader = lines[separatorIndex - 1];
    const headerCols = rawHeader
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

    if (headerCols.length >= 2) {
      const dataLines = lines.slice(separatorIndex + 1);
      let html = '<div class="page-table-wrapper"><table class="page-table"><thead><tr>';
      headerCols.forEach((h) => {
        html += `<th>${formatInlineTextWithLinks(h || ' ')}</th>`;
      });
      html += '</tr></thead><tbody>';

      dataLines.forEach((line) => {
        if (!line.includes('|')) return;
        const cells = line
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
        html += '<tr>';
        for (let i = 0; i < headerCols.length; i++) {
          html += `<td>${formatInlineTextWithLinks(cells[i] || ' ')}</td>`;
        }
        html += '</tr>';
      });

      html += '</tbody></table></div><p><br></p>';
      return html;
    }
  }

  // 2. Check for Tab-separated values (TSV: copied from Google Sheets / Excel)
  const tabLines = trimmedText.split(/\r?\n/).filter(Boolean);
  const isTsv = tabLines.length >= 2 && tabLines.some((l) => l.includes('\t'));
  if (isTsv) {
    const matrix = tabLines.map((l) => l.split('\t').map((c) => c.trim()));
    const colCount = Math.max(...matrix.map((r) => r.length));
    if (colCount >= 2) {
      const headerRow = matrix[0];
      const bodyRows = matrix.slice(1);

      let html = '<div class="page-table-wrapper"><table class="page-table"><thead><tr>';
      for (let i = 0; i < colCount; i++) {
        html += `<th>${formatInlineTextWithLinks(headerRow[i] || `Columna ${i + 1}`)}</th>`;
      }
      html += '</tr></thead><tbody>';

      bodyRows.forEach((row) => {
        html += '<tr>';
        for (let i = 0; i < colCount; i++) {
          html += `<td>${formatInlineTextWithLinks(row[i] || ' ')}</td>`;
        }
        html += '</tr>';
      });

      html += '</tbody></table></div><p><br></p>';
      return html;
    }
  }

  return null;
}

// Convert plain text with markdown-like syntax into clean HTML
function markdownTextToHtml(text: string): string {
  // Check if text is a table in Markdown or TSV first
  const parsedTable = parseTableFromPlainText(text);
  if (parsedTable) {
    return parsedTable;
  }

  // If it already looks like HTML with tags, return cleaned
  if (/<(p|h[1-6]|ul|ol|li|blockquote|table|tr|th|td)[^>]*>/i.test(text)) {
    return text;
  }

  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Unordered list: - item, * item, • item
    const ulMatch = rawLine.match(/^(\s*)(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${formatInlineTextWithLinks(ulMatch[2])}</li>`);
      continue;
    }

    // Ordered list: 1. item
    const olMatch = rawLine.match(/^(\s*)\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${formatInlineTextWithLinks(olMatch[2])}</li>`);
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      closeLists();
      out.push(`<h1>${formatInlineTextWithLinks(trimmed.slice(2))}</h1>`);
      continue;
    }
    if (trimmed.startsWith('## ')) {
      closeLists();
      out.push(`<h2>${formatInlineTextWithLinks(trimmed.slice(3))}</h2>`);
      continue;
    }
    if (trimmed.startsWith('### ')) {
      closeLists();
      out.push(`<h3>${formatInlineTextWithLinks(trimmed.slice(4))}</h3>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      closeLists();
      out.push(`<blockquote>${formatInlineTextWithLinks(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    // Divider
    if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
      closeLists();
      out.push('<hr />');
      continue;
    }

    // Empty line
    if (!trimmed) {
      closeLists();
      out.push('<p><br></p>');
      continue;
    }

    // Normal paragraph
    closeLists();
    out.push(`<p>${formatInlineTextWithLinks(rawLine)}</p>`);
  }

  closeLists();

  return out.join('');
}

// Sanitize HTML pasted from clipboard (Google Docs, Notion, Web, Excel, Sheets)
function sanitizeHtml(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const allowedTags = new Set([
    'H1', 'H2', 'H3', 'H4', 'P', 'UL', 'OL', 'LI', 'BLOCKQUOTE',
    'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'HR', 'BR', 'A',
    'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'COLGROUP', 'COL', 'CAPTION',
    'DIV', 'SPAN'
  ]);

  function cleanNode(node: Node, insideAnchor = false): Node | null {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!insideAnchor && node.nodeValue) {
        const linkedFrag = createLinkFragmentFromText(node.nodeValue);
        if (linkedFrag) return linkedFrag;
      }
      return node.cloneNode(true);
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const tag = el.tagName.toUpperCase();

      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'META' || tag === 'LINK') {
        return null;
      }

      // Convert divs that act like paragraphs or list items, unless they contain a table
      let targetTag = tag;
      if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
        if (el.querySelector('table')) {
          const frag = document.createDocumentFragment();
          node.childNodes.forEach((child) => {
            const cleanedChild = cleanNode(child, insideAnchor);
            if (cleanedChild) frag.appendChild(cleanedChild);
          });
          return frag;
        }
        targetTag = 'P';
      }

      if (!allowedTags.has(targetTag)) {
        // Flatten non-allowed tags into a document fragment of their cleaned children
        const frag = document.createDocumentFragment();
        node.childNodes.forEach((child) => {
          const cleanedChild = cleanNode(child, insideAnchor);
          if (cleanedChild) frag.appendChild(cleanedChild);
        });
        return frag;
      }

      const cleanEl = document.createElement(targetTag.toLowerCase());

      // If it's a table, ensure page-table class and wrap in page-table-wrapper
      if (targetTag === 'TABLE') {
        cleanEl.className = 'page-table';
        const wrapper = document.createElement('div');
        wrapper.className = 'page-table-wrapper';
        wrapper.appendChild(cleanEl);

        // Recursively clean children inside cleanEl
        node.childNodes.forEach((child) => {
          const cleanedChild = cleanNode(child, insideAnchor);
          if (cleanedChild) cleanEl.appendChild(cleanedChild);
        });
        return wrapper;
      }

      // Preserve table cell attributes: colspan & rowspan
      if (targetTag === 'TH' || targetTag === 'TD') {
        const colspan = el.getAttribute('colspan');
        if (colspan && Number(colspan) > 1) {
          cleanEl.setAttribute('colspan', colspan);
        }
        const rowspan = el.getAttribute('rowspan');
        if (rowspan && Number(rowspan) > 1) {
          cleanEl.setAttribute('rowspan', rowspan);
        }
      }

      // If link, preserve safe href
      const nextInsideAnchor = insideAnchor || targetTag === 'A';
      if (targetTag === 'A') {
        const rawHref = el.getAttribute('href') || '';
        const safeHref = rawHref.startsWith('#') ? rawHref : normalizeLinkHref(rawHref);
        if (safeHref) {
          cleanEl.setAttribute('href', safeHref);
          cleanEl.setAttribute('target', '_blank');
          cleanEl.setAttribute('rel', 'noopener noreferrer');
        }
      }

      // Recursively clean children
      node.childNodes.forEach((child) => {
        const cleanedChild = cleanNode(child, nextInsideAnchor);
        if (cleanedChild) cleanEl.appendChild(cleanedChild);
      });

      return cleanEl;
    }
    return null;
  }

  const container = document.createElement('div');
  doc.body.childNodes.forEach((child) => {
    const cleaned = cleanNode(child);
    if (cleaned) container.appendChild(cleaned);
  });

  return container.innerHTML;
}

export const PageEditorModal: React.FC<PageEditorModalProps> = ({
  isOpen,
  page,
  context,
  groups,
  saveStatus,
  saveCountdown,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [saveIndicator, setSaveIndicator] = useState<'saved' | 'saving'>('saved');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [activeTableEl, setActiveTableEl] = useState<HTMLTableElement | null>(null);
  const [activeCellEl, setActiveCellEl] = useState<HTMLTableCellElement | null>(null);

  const editorRef = useRef<HTMLDivElement>(null);
  const debounceSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isUpdatingFromPropRef = useRef<boolean>(false);

  // Detect if cursor is currently within a table or cell
  const updateActiveTableState = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) {
      setActiveTableEl(null);
      setActiveCellEl(null);
      return;
    }
    const anchorNode = sel.anchorNode;
    if (!anchorNode || !editorRef.current.contains(anchorNode)) {
      setActiveTableEl(null);
      setActiveCellEl(null);
      return;
    }
    const el = (anchorNode.nodeType === Node.ELEMENT_NODE ? anchorNode : anchorNode.parentElement) as HTMLElement | null;
    const cell = el?.closest('td, th') as HTMLTableCellElement | null;
    const table = el?.closest('table') as HTMLTableElement | null;
    setActiveCellEl(cell);
    setActiveTableEl(table);
  }, []);

  // Helper to place caret inside a cell
  const placeCaretAtEnd = (el: HTMLElement) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    el.focus();
  };

  // Initialize or update fields when page changes
  useEffect(() => {
    if (!isOpen || !page) return;

    setTitle(page.title || '');
    setGroupId(page.groupId || null);
    setConfirmDelete(false);
    setSaveIndicator('saved');
    setActiveTableEl(null);
    setActiveCellEl(null);

    // Populate editor HTML
    if (editorRef.current) {
      isUpdatingFromPropRef.current = true;
      const initialHtml = page.content || '<p><br></p>';
      editorRef.current.innerHTML = initialHtml;
      linkifyDomTextNodes(editorRef.current);

      setTimeout(() => {
        isUpdatingFromPropRef.current = false;
        updateActiveTableState();
      }, 50);
    }
  }, [isOpen, page?.id, updateActiveTableState]);

  // Handle keyboard shortcuts (Esc to close, Ctrl/Cmd+S to save)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDelete) {
          setConfirmDelete(false);
        } else {
          handleImmediateSave();
          onClose();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleImmediateSave();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, confirmDelete, onClose, title, groupId, page?.id]);

  // Sync edits to parent state; App.tsx orchestrates the 3s countdown to Firestore
  const triggerSave = useCallback(
    (newTitle: string, newGroupId: string | null) => {
      if (!page) return;
      setSaveIndicator('saving');

      if (debounceSaveTimerRef.current) {
        clearTimeout(debounceSaveTimerRef.current);
      }

      debounceSaveTimerRef.current = setTimeout(() => {
        const content = editorRef.current?.innerHTML || '';
        onSave(page.id, newTitle.trim() || 'Sin título', content, newGroupId);
      }, 120);
    },
    [page, onSave]
  );

  const handleImmediateSave = () => {
    if (!page) return;
    if (debounceSaveTimerRef.current) {
      clearTimeout(debounceSaveTimerRef.current);
    }
    if (editorRef.current) {
      linkifyDomTextNodes(editorRef.current);
    }
    const content = editorRef.current?.innerHTML || '';
    onSave(page.id, title.trim() || 'Sin título', content, groupId);
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setTitle(val);
    triggerSave(val, groupId);
  };

  const handleGroupChange = (newGroupId: string | null) => {
    setGroupId(newGroupId);
    triggerSave(title, newGroupId);
  };

  // Editor content change listener
  const handleContentInput = () => {
    if (isUpdatingFromPropRef.current) return;
    triggerSave(title, groupId);
  };

  // Smart Paste Handler
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();

    const htmlData = e.clipboardData.getData('text/html');
    const textData = e.clipboardData.getData('text/plain');

    // 1. Check for table in plain text (Markdown / TSV)
    if (textData) {
      const parsedTable = parseTableFromPlainText(textData);
      if (parsedTable) {
        document.execCommand('insertHTML', false, parsedTable);
        triggerSave(title, groupId);
        return;
      }
    }

    // 2. Formatted HTML (from Word / Google Docs / Rich Web)
    let processedHtml = '';
    if (htmlData && htmlData.trim().length > 0) {
      processedHtml = sanitizeHtml(htmlData);
    } else if (textData) {
      processedHtml = markdownTextToHtml(textData);
    }

    if (processedHtml) {
      document.execCommand('insertHTML', false, processedHtml);
    }

    triggerSave(title, groupId);
  };

  // Toolbar action helpers
  const applyFormat = (command: string, value: string | undefined = undefined) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    triggerSave(title, groupId);
  };

  const applyHeading = (tag: 'BLOCKQUOTE') => {
    editorRef.current?.focus();
    document.execCommand('formatBlock', false, `<${tag}>`);
    triggerSave(title, groupId);
  };

  const insertDivider = () => {
    editorRef.current?.focus();
    document.execCommand('insertHorizontalRule', false);
    triggerSave(title, groupId);
  };

  // Insert a new table (defaults to 3x3 with header row)
  const insertTable = (rows = 3, cols = 3) => {
    editorRef.current?.focus();
    let html = '<div class="page-table-wrapper"><table class="page-table"><thead><tr>';
    for (let i = 1; i <= cols; i++) {
      html += `<th>Columna ${i}</th>`;
    }
    html += '</tr></thead><tbody>';
    for (let r = 1; r < rows; r++) {
      html += '<tr>';
      for (let c = 1; c <= cols; c++) {
        html += '<td><br></td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table></div><p><br></p>';

    document.execCommand('insertHTML', false, html);
    triggerSave(title, groupId);
    setTimeout(updateActiveTableState, 60);
  };

  // Add row after current active cell
  const handleAddRowAfter = () => {
    if (!activeTableEl) return;
    const currentRow = activeCellEl?.closest('tr');
    const colsCount = activeTableEl.rows[0]?.cells.length || 3;

    const newTr = document.createElement('tr');
    for (let i = 0; i < colsCount; i++) {
      const td = document.createElement('td');
      td.innerHTML = '<br>';
      newTr.appendChild(td);
    }

    if (currentRow) {
      if (currentRow.parentElement?.tagName === 'THEAD') {
        const tbody = activeTableEl.querySelector('tbody');
        if (tbody && tbody.firstChild) {
          tbody.insertBefore(newTr, tbody.firstChild);
        } else if (tbody) {
          tbody.appendChild(newTr);
        } else {
          currentRow.after(newTr);
        }
      } else {
        currentRow.after(newTr);
      }
    } else {
      const tbody = activeTableEl.querySelector('tbody') || activeTableEl;
      tbody.appendChild(newTr);
    }

    const firstTd = newTr.querySelector('td');
    if (firstTd) {
      placeCaretAtEnd(firstTd);
    }
    triggerSave(title, groupId);
    setTimeout(updateActiveTableState, 50);
  };

  // Add column after current active cell
  const handleAddColumnAfter = () => {
    if (!activeTableEl) return;
    const colIndex = activeCellEl ? activeCellEl.cellIndex : (activeTableEl.rows[0]?.cells.length - 1 || 0);

    Array.from(activeTableEl.rows).forEach((row) => {
      const isHeader = row.parentElement?.tagName === 'THEAD' || row.querySelector('th');
      const newCell = document.createElement(isHeader ? 'th' : 'td');
      if (isHeader) {
        newCell.innerText = `Col ${row.cells.length + 1}`;
      } else {
        newCell.innerHTML = '<br>';
      }

      if (row.cells[colIndex]) {
        row.cells[colIndex].after(newCell);
      } else {
        row.appendChild(newCell);
      }
    });

    triggerSave(title, groupId);
    setTimeout(updateActiveTableState, 50);
  };

  // Delete row where current active cell resides
  const handleDeleteCurrentRow = () => {
    if (!activeTableEl) return;
    const currentRow = activeCellEl?.closest('tr');
    if (!currentRow) return;

    if (activeTableEl.rows.length <= 1) {
      handleDeleteTable();
      return;
    }

    const nextRow = currentRow.nextElementSibling || currentRow.previousElementSibling;
    currentRow.remove();

    if (nextRow) {
      const cellToFocus = nextRow.querySelector('td, th') as HTMLElement | null;
      if (cellToFocus) placeCaretAtEnd(cellToFocus);
    }

    triggerSave(title, groupId);
    setTimeout(updateActiveTableState, 50);
  };

  // Delete column where current active cell resides
  const handleDeleteCurrentColumn = () => {
    if (!activeTableEl) return;
    const colIndex = activeCellEl ? activeCellEl.cellIndex : -1;
    if (colIndex === -1) return;

    const totalCols = activeTableEl.rows[0]?.cells.length || 0;
    if (totalCols <= 1) {
      handleDeleteTable();
      return;
    }

    Array.from(activeTableEl.rows).forEach((row) => {
      if (row.cells[colIndex]) {
        row.cells[colIndex].remove();
      }
    });

    triggerSave(title, groupId);
    setTimeout(updateActiveTableState, 50);
  };

  // Delete the whole table
  const handleDeleteTable = () => {
    if (!activeTableEl) return;
    const wrapper = activeTableEl.closest('.page-table-wrapper') || activeTableEl;
    wrapper.remove();
    setActiveTableEl(null);
    setActiveCellEl(null);
    editorRef.current?.focus();
    triggerSave(title, groupId);
  };

  // Auto-linkify a typed URL immediately before the caret when pressing Space or Enter
  const linkifyUrlBeforeCaret = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    if (range.startContainer.nodeType !== Node.TEXT_NODE) return;

    const textNode = range.startContainer as Text;
    if (textNode.parentElement?.closest('a')) return;

    const offset = range.startOffset;
    const textBeforeCaret = (textNode.nodeValue || '').slice(0, offset);
    const urlMatch = textBeforeCaret.match(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)$/i);
    if (!urlMatch) return;

    const rawUrl = urlMatch[0];
    const { cleanUrl, trailing } = splitTrailingUrlPunctuation(rawUrl);
    const safeHref = normalizeLinkHref(cleanUrl);
    if (!safeHref) return;

    const urlStart = offset - rawUrl.length;
    const fullText = textNode.nodeValue || '';
    const prefix = fullText.slice(0, urlStart);
    const suffix = trailing + fullText.slice(offset);

    const parent = textNode.parentNode;
    if (!parent) return;

    const prefixNode = prefix ? document.createTextNode(prefix) : null;
    const anchor = document.createElement('a');
    anchor.href = safeHref;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = cleanUrl;
    const suffixNode = document.createTextNode(suffix);

    if (prefixNode) parent.insertBefore(prefixNode, textNode);
    parent.insertBefore(anchor, textNode);
    parent.insertBefore(suffixNode, textNode);
    parent.removeChild(textNode);

    const nextRange = document.createRange();
    nextRange.setStart(suffixNode, trailing.length);
    nextRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nextRange);
  };

  // Handle keydown in canvas (auto-link URLs on Space/Enter & Tab navigation in tables)
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      linkifyUrlBeforeCaret();
    }

    if (e.key === 'Tab') {
      const sel = window.getSelection();
      const node = sel?.anchorNode;
      const el = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement) as HTMLElement | null;
      const currentCell = el?.closest('td, th') as HTMLTableCellElement | null;
      const table = el?.closest('table') as HTMLTableElement | null;

      if (currentCell && table) {
        e.preventDefault();
        const allCells = Array.from(table.querySelectorAll<HTMLTableCellElement>('th, td'));
        const currentIndex = allCells.indexOf(currentCell);

        if (e.shiftKey) {
          // Move backward
          if (currentIndex > 0) {
            placeCaretAtEnd(allCells[currentIndex - 1]);
          }
        } else {
          // Move forward
          if (currentIndex < allCells.length - 1) {
            placeCaretAtEnd(allCells[currentIndex + 1]);
          } else {
            // At last cell: automatically append a new row!
            const colsCount = table.rows[0]?.cells.length || 3;
            const newTr = document.createElement('tr');
            for (let i = 0; i < colsCount; i++) {
              const td = document.createElement('td');
              td.innerHTML = '<br>';
              newTr.appendChild(td);
            }
            const tbody = table.querySelector('tbody') || table;
            tbody.appendChild(newTr);
            const firstTd = newTr.querySelector('td');
            if (firstTd) {
              placeCaretAtEnd(firstTd);
            }
            triggerSave(title, groupId);
          }
        }
        setTimeout(updateActiveTableState, 40);
        return;
      }
    }
  };

  // Open clicked links inside the contentEditable body in a new tab
  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const anchor = target?.closest('a') as HTMLAnchorElement | null;
    if (!anchor || !editorRef.current?.contains(anchor)) return;

    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;

    const rawHref = anchor.getAttribute('href') || anchor.innerText || '';
    const safeHref = normalizeLinkHref(rawHref);
    if (!safeHref) return;

    e.preventDefault();
    e.stopPropagation();

    const tempAnchor = document.createElement('a');
    tempAnchor.href = safeHref;
    tempAnchor.target = '_blank';
    tempAnchor.rel = 'noopener noreferrer';
    tempAnchor.style.display = 'none';
    document.body.appendChild(tempAnchor);
    tempAnchor.click();
    document.body.removeChild(tempAnchor);
  };

  const handleCanvasBlur = () => {
    if (!editorRef.current || isUpdatingFromPropRef.current) return;
    if (linkifyDomTextNodes(editorRef.current)) {
      triggerSave(title, groupId);
    }
  };

  // Copy entire document text
  const handleCopyDocument = async () => {
    if (!editorRef.current) return;
    try {
      const rawText = (title ? `${title}\n\n` : '') + editorRef.current.innerText;
      await navigator.clipboard.writeText(rawText);
      setCopiedDoc(true);
      setTimeout(() => setCopiedDoc(false), 2000);
    } catch (_) {}
  };

  if (!isOpen || !page || !context) return null;

  // Words and chars count
  const rawContent = editorRef.current?.innerText || '';
  const wordCount = rawContent.trim() ? rawContent.trim().split(/\s+/).length : 0;
  const charCount = rawContent.length;

  return (
    <div className="modal-overlay" onClick={() => { handleImmediateSave(); onClose(); }}>
      <div
        className="modal-box modal-page-editor"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="page-title-input"
      >
        {/* TOP BAR / BREADCRUMBS */}
        <div className="page-modal-topbar">
          <div className="page-modal-breadcrumb">
            <span
              className="page-ctx-badge"
              style={{ borderLeftColor: context.color }}
            >
              {context.name.toUpperCase()}
            </span>
            <span className="page-bc-sep">/</span>
            
            {/* Group assignment selector */}
            <div className="page-group-picker">
              <Folder size={11} className="text-ink-40" />
              <select
                value={groupId || ''}
                onChange={(e) => handleGroupChange(e.target.value ? e.target.value : null)}
                className="page-group-select"
                title="Mover página a grupo o raíz del contexto"
              >
                <option value="">(Raíz del contexto)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Grupo: {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="page-modal-top-actions">
            {/* Save indicator with live countdown */}
            <span
              className={`page-save-indicator ${
                saveStatus === 'saving' || (saveIndicator === 'saving' && saveCountdown !== null)
                  ? 'saving'
                  : 'saved'
              }`}
            >
              {saveStatus === 'saving'
                ? `Guardando ${saveCountdown ? `${saveCountdown}s` : '1s'}`
                : saveIndicator === 'saving' && saveCountdown !== null
                ? `Guardando ${saveCountdown}s`
                : '✓ Guardado'}
            </span>

            {/* Word count */}
            <span className="page-stat-pill" title={`${charCount} caracteres`}>
              {wordCount} {wordCount === 1 ? 'palabra' : 'palabras'}
            </span>

            {/* Copy button */}
            <button
              type="button"
              className="page-top-btn"
              onClick={handleCopyDocument}
              title="Copiar contenido de la página"
            >
              {copiedDoc ? <Check size={12} className="text-green-500" /> : <Copy size={12} />}
              <span className="btn-lbl">{copiedDoc ? 'COPIADO' : 'COPIAR'}</span>
            </button>

            {/* Delete button with inline confirmation */}
            {confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="page-top-btn danger"
                  onClick={() => onDelete(page.id)}
                  title="Confirmar eliminación"
                >
                  <Trash2 size={12} />
                  <span>¿CONFIRMAR?</span>
                </button>
                <button
                  type="button"
                  className="page-top-btn"
                  onClick={() => setConfirmDelete(false)}
                >
                  NO
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="page-top-btn danger-hover"
                onClick={() => setConfirmDelete(true)}
                title="Eliminar página"
              >
                <Trash2 size={12} />
              </button>
            )}

            {/* Close button */}
            <button
              type="button"
              className="page-top-btn close"
              onClick={() => {
                handleImmediateSave();
                onClose();
              }}
              title="Cerrar (Esc)"
              aria-label="Cerrar editor"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* NOTION-STYLE FORMATTING TOOLBAR */}
        <div className="page-toolbar" role="toolbar" aria-label="Herramientas de formato">
          <div className="page-toolbar-group">
            <button
              type="button"
              className="page-tb-btn"
              onClick={() => applyFormat('bold')}
              title="Negrita (Ctrl+B)"
            >
              <Bold size={13} />
            </button>
            <button
              type="button"
              className="page-tb-btn"
              onClick={() => applyFormat('italic')}
              title="Cursiva (Ctrl+I)"
            >
              <Italic size={13} />
            </button>
            <button
              type="button"
              className="page-tb-btn"
              onClick={() => applyFormat('underline')}
              title="Subrayado (Ctrl+U)"
            >
              <Underline size={13} />
            </button>
          </div>

          <div className="page-tb-divider" />

          <div className="page-toolbar-group">
            <button
              type="button"
              className="page-tb-btn"
              onClick={() => applyFormat('insertUnorderedList')}
              title="Lista de viñetas"
            >
              <List size={13} />
              <span className="tb-text">Lista</span>
            </button>
            <button
              type="button"
              className="page-tb-btn"
              onClick={() => applyFormat('insertOrderedList')}
              title="Lista numerada"
            >
              <ListOrdered size={13} />
              <span className="tb-text">1. 2. 3.</span>
            </button>
          </div>

          <div className="page-tb-divider" />

          <div className="page-toolbar-group">
            <button
              type="button"
              className="page-tb-btn"
              onClick={() => applyHeading('BLOCKQUOTE')}
              title="Cita en bloque"
            >
              <Quote size={13} />
            </button>
            <button
              type="button"
              className="page-tb-btn"
              onClick={insertDivider}
              title="Línea divisoria"
            >
              <Minus size={13} />
            </button>
          </div>

          <div className="page-tb-divider" />

          {/* Table Creation Button */}
          <div className="page-toolbar-group">
            <button
              type="button"
              className="page-tb-btn table-accent"
              onClick={() => insertTable(3, 3)}
              title="Insertar tabla básica (3×3)"
            >
              <Table size={13} />
              <span className="tb-text">Tabla</span>
            </button>
          </div>
        </div>

        {/* CONTEXTUAL TABLE EDITING TOOLBAR */}
        {activeTableEl && (
          <div className="page-table-toolbar" role="toolbar" aria-label="Herramientas de tabla">
            <div className="table-tb-info">
              <Table size={12} className="text-accent" />
              <span className="table-tb-title">TABLA ACTIVA</span>
            </div>

            <div className="table-tb-actions">
              <button
                type="button"
                className="table-tb-btn"
                onClick={handleAddRowAfter}
                title="Insertar fila debajo de la celda activa"
              >
                <Plus size={11} className="inline mr-1" /> Fila
              </button>
              <button
                type="button"
                className="table-tb-btn"
                onClick={handleAddColumnAfter}
                title="Insertar columna a la derecha de la celda activa"
              >
                <Plus size={11} className="inline mr-1" /> Columna
              </button>
              <div className="table-tb-divider" />
              <button
                type="button"
                className="table-tb-btn danger"
                onClick={handleDeleteCurrentRow}
                title="Eliminar fila actual"
              >
                - Fila
              </button>
              <button
                type="button"
                className="table-tb-btn danger"
                onClick={handleDeleteCurrentColumn}
                title="Eliminar columna actual"
              >
                - Columna
              </button>
              <button
                type="button"
                className="table-tb-btn delete-table"
                onClick={handleDeleteTable}
                title="Eliminar toda la tabla"
              >
                <Trash2 size={11} className="inline mr-1" /> Eliminar tabla
              </button>
            </div>
          </div>
        )}

        {/* EDITOR BODY */}
        <div className="page-editor-body">
          {/* Page Title */}
          <input
            id="page-title-input"
            className="page-title-input"
            value={title}
            placeholder="Título del documento o página…"
            maxLength={150}
            onChange={handleTitleChange}
          />

          {/* Page Metadata Bar */}
          <div className="page-meta-row">
            <span className="page-meta-item">
              ÚLTIMA MODIFICACIÓN: {fmtUp(page.updatedAt || Date.now())}
            </span>
            <span className="page-meta-item">
              {groupId
                ? `GRUPO: ${groups.find((g) => g.id === groupId)?.name || 'Desconocido'}`
                : 'RAÍZ DEL CONTEXTO'}
            </span>
          </div>

          {/* Editable Content Area with Smart Paste */}
          <div
            ref={editorRef}
            className="page-content-canvas"
            contentEditable
            suppressContentEditableWarning
            onInput={handleContentInput}
            onPaste={handlePaste}
            onClick={(e) => {
              handleCanvasClick(e);
              updateActiveTableState();
            }}
            onBlur={handleCanvasBlur}
            onKeyUp={updateActiveTableState}
            onMouseUp={updateActiveTableState}
            onFocus={updateActiveTableState}
            onKeyDown={handleEditorKeyDown}
            data-placeholder="Comienza a escribir o pega texto con listas, tablas o documentos…"
          />
        </div>
      </div>
    </div>
  );
};
