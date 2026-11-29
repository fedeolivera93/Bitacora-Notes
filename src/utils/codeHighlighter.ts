import Prism from 'prismjs';

// Load commonly used syntax definitions in Prism
import 'prismjs/components/prism-markup'; // HTML, XML, SVG
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-markdown';

export const SUPPORTED_LANGUAGES = [
  { id: 'html', label: 'HTML / XML' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'css', label: 'CSS' },
  { id: 'python', label: 'Python' },
  { id: 'json', label: 'JSON' },
  { id: 'sql', label: 'SQL' },
  { id: 'bash', label: 'Bash / Shell' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'plaintext', label: 'Texto plano' },
] as const;

export type SupportedLanguage = typeof SUPPORTED_LANGUAGES[number]['id'];

// Escape HTML entities to prevent XSS and ensure exact symbol rendering
export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Safely highlight code using Prism.js with HTML entity protection
export function highlightCode(code: string, language: string = 'javascript'): string {
  if (!code) return '';

  const normalizedLang = language.toLowerCase().trim();

  // Plain text fallback: strictly escape HTML
  if (normalizedLang === 'plaintext' || normalizedLang === 'text' || normalizedLang === 'none') {
    return escapeHtml(code);
  }

  // Map aliases
  const langKey =
    normalizedLang === 'html' || normalizedLang === 'xml' || normalizedLang === 'svg'
      ? 'markup'
      : normalizedLang === 'js'
      ? 'javascript'
      : normalizedLang === 'ts'
      ? 'typescript'
      : normalizedLang === 'py'
      ? 'python'
      : normalizedLang === 'sh' || normalizedLang === 'shell'
      ? 'bash'
      : normalizedLang;

  const grammar = Prism.languages[langKey];
  if (grammar) {
    try {
      return Prism.highlight(code, grammar, langKey);
    } catch (_) {
      return escapeHtml(code);
    }
  }

  return escapeHtml(code);
}

// Heuristic detection to identify programming language or HTML from pasted text
export function detectCodeLanguage(text: string): SupportedLanguage {
  const trimmed = text.trim();
  if (!trimmed) return 'plaintext';

  // 1. HTML / XML detection
  if (
    /^<!DOCTYPE\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    /<(div|span|p|a|h[1-6]|table|tr|td|th|ul|ol|li|button|form|input|select|script|style|meta|link|svg)[\s>]/i.test(trimmed)
  ) {
    return 'html';
  }

  // 2. JSON detection
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch (_) {
      // not JSON
    }
  }

  // 3. SQL detection
  if (
    /\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+.+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(trimmed)
  ) {
    return 'sql';
  }

  // 4. Python detection
  if (
    /\bdef\s+[a-zA-Z_]\w*\s*\(/.test(trimmed) ||
    /\bimport\s+[a-zA-Z_]\w*/.test(trimmed) ||
    /\bfrom\s+[a-zA-Z_]\w*\s+import\b/.test(trimmed) ||
    /\belif\s+.*:/.test(trimmed) ||
    /\bprint\(/.test(trimmed)
  ) {
    return 'python';
  }

  // 5. CSS detection
  if (
    /[.#][\w-]+\s*\{[^}]*(?:color|background|padding|margin|display|flex|grid|font-|border)[^}]*\}/i.test(trimmed) ||
    /@media\s*\(/.test(trimmed)
  ) {
    return 'css';
  }

  // 6. Bash / Shell detection
  if (
    /^#!\/bin\/(bash|sh|zsh)/.test(trimmed) ||
    /^(sudo\s+|npm\s+|pnpm\s+|yarn\s+|git\s+|docker\s+|curl\s+|cd\s+|chmod\s+)/m.test(trimmed)
  ) {
    return 'bash';
  }

  // 7. TypeScript detection
  if (
    /\binterface\s+[A-Z]\w*\s*\{/.test(trimmed) ||
    /\btype\s+[A-Z]\w*\s*=/.test(trimmed) ||
    /:\s*(string|number|boolean|any|void|React\.FC|Promise<)/.test(trimmed)
  ) {
    return 'typescript';
  }

  // 8. JavaScript detection
  if (
    /\b(const|let|var)\s+[a-zA-Z_$]/.test(trimmed) ||
    /\bfunction\s+[a-zA-Z_$]/.test(trimmed) ||
    /\bconsole\.(log|error|warn)\(/.test(trimmed) ||
    /=>\s*\{/.test(trimmed) ||
    /\bexport\s+(default\s+)?/.test(trimmed)
  ) {
    return 'javascript';
  }

  return 'plaintext';
}

// Determines if plain text pasted by the user is unambiguously code or HTML markup
export function isLikelyCodeOrHtml(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // Obvious HTML document or snippet
  if (
    /^<!DOCTYPE/i.test(trimmed) ||
    /^<html/i.test(trimmed) ||
    /<(script|style|template|svg|form|table)[\s>]/i.test(trimmed)
  ) {
    return true;
  }

  // HTML block with tags and attributes
  const htmlTagMatch = trimmed.match(/<([a-z1-6]+)(?:\s+[^>]+)?>[\s\S]*<\/\1>/i);
  if (htmlTagMatch && htmlTagMatch[0].length > 15) {
    return true;
  }

  // Code indicators: multiple lines with programming syntax
  const lines = trimmed.split('\n');
  if (lines.length >= 2) {
    const hasCodeKeywords =
      /\b(const|let|var|function|import|export|class|def|return|if|else|switch|case|try|catch|for|while|SELECT|FROM|WHERE)\b/.test(
        trimmed
      );
    const hasBraces = (trimmed.includes('{') && trimmed.includes('}')) || (trimmed.includes('(') && trimmed.includes(')'));
    const hasIndentation = lines.some((l) => /^\s{2,}|\t/.test(l));

    if (hasCodeKeywords && (hasBraces || hasIndentation)) {
      return true;
    }
  }

  return false;
}

// Generates the complete HTML for a code block card with language header, copy button, and syntax highlight
export function createCodeCardHtml(
  rawCode: string,
  language: SupportedLanguage = 'javascript'
): string {
  const highlighted = highlightCode(rawCode, language);

  let optionsHtml = '';
  SUPPORTED_LANGUAGES.forEach((lang) => {
    const isSelected = lang.id === language ? ' selected' : '';
    optionsHtml += `<option value="${lang.id}"${isSelected}>${lang.label}</option>`;
  });

  return `<div class="page-code-card" data-language="${language}"><div class="code-card-header" contenteditable="false"><div class="code-card-lang-wrap"><span class="code-card-icon">&lt;/&gt;</span><select class="code-lang-select" aria-label="Lenguaje de programación">${optionsHtml}</select></div><div class="code-card-actions"><button type="button" class="page-code-copy-btn" title="Copiar código al portapapeles">Copiar</button><button type="button" class="page-code-del-btn" title="Eliminar bloque de código" aria-label="Eliminar bloque">✕</button></div></div><pre class="page-code-block" spellcheck="false"><code class="language-${language}" contenteditable="true">${highlighted}</code></pre></div><p><br></p>`;
}
