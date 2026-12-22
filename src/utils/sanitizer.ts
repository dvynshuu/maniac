import DOMPurify from 'dompurify';

let purify: any = DOMPurify;
if (typeof DOMPurify === 'function' && typeof window !== 'undefined') {
  purify = (DOMPurify as any)(window);
}

// Defense-in-depth: Block data URIs in src attributes to mitigate SVG XSS vectors.
// We strictly use Blob URIs or standard HTTP/HTTPS URIs for images.
if (purify && typeof purify.addHook === 'function') {
  purify.addHook('uponSanitizeAttribute', function (_node: any, data: any) {
    if (data.attrName === 'src') {
      const url = data.attrValue.trim().toLowerCase();
      if (url.startsWith('data:')) {
        data.keepAttr = false;
      }
    }
  });
}

const SAFE_FALLBACK_STRIP_TAGS = /<\/?(script|style|iframe|form|input|button|svg|math|object|embed|base)\b[^>]*>/gi;
const SAFE_FALLBACK_HANDLERS = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const SAFE_FALLBACK_PROTO = /(href|src|action|data)\s*=\s*(?:(["'])\s*(?:javascript|vbscript|data):[^"']*\2|(?:javascript|vbscript|data):[^\s>]+)/gi;

function fallbackSanitizeHtml(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(SAFE_FALLBACK_STRIP_TAGS, '')
    .replace(SAFE_FALLBACK_HANDLERS, '')
    .replace(SAFE_FALLBACK_PROTO, '$1=$2#$2');
}

/**
 * Sanitizes HTML content to prevent XSS attacks.
 */
export const sanitize = (html: any): string => {
  if (typeof html !== 'string') return html as any;
  if (!purify || typeof purify.sanitize !== 'function') {
    return fallbackSanitizeHtml(html);
  }
  
  return purify.sanitize(html, {
    ALLOWED_TAGS: [
      'b', 'i', 'em', 'strong', 'u', 's', 'code', 'pre', 'a', 'span', 'br',
      'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'img', 'div', 'p'
    ],
    ALLOWED_ATTR: [
      'href', 'target', 'rel', 'src', 'alt', 'class', 'contenteditable', 'data-page-id',
      'data-mention', 'data-transclusion', 'data-block-id', 'data-text',
      'data-block-type', 'data-title', 'data-icon', 'data-db-chip', 'data-db-id',
      'data-label', 'data-backlink'
    ],
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'form', 'input', 'button', 'svg', 'math', 'object', 'embed', 'base'],
    FORBID_ATTR: ['onerror', 'onclick', 'onload', 'onmouseover', 'onmouseout', 'onfocus', 'onblur'],
    ALLOW_DATA_ATTR: false,
  });
};

export const content_sanitizer = sanitize;

const URL_PROPERTY_KEYS = new Set(['url', 'src', 'href', 'coverimage', 'favicon', 'thumbnail']);
const RAW_TEXT_PROPERTY_KEYS = new Set([
  'code', 'formula', 'question', 'answer', 'clozetext',
  'caption', 'buttonlabel', 'templatetitle', 'name', 'label', 'language', 'diagramtype', 'emoji'
]);
const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:', 'blob:']);

function isUrlPropertyKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.includes('url') || URL_PROPERTY_KEYS.has(lower);
}

/**
 * Recursively sanitizes object properties and arrays.
 */
export const sanitizeObject = (obj: any): any => {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map(item => (
      typeof item === 'string'
        ? (/^(https?:|javascript:|vbscript:|data:)/i.test(item.trim()) ? sanitizeUrl(item) : sanitize(item))
        : (typeof item === 'object' ? sanitizeObject(item) : item)
    ));
  }
  const cleanProps: Record<string, any> = {};
  for (const key in obj) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const val = obj[key];
    if (typeof val === 'string') {
      if (isUrlPropertyKey(key) || /^https?:\/\//i.test(val.trim())) {
        cleanProps[key] = sanitizeUrl(val);
      } else if (RAW_TEXT_PROPERTY_KEYS.has(key.toLowerCase())) {
        cleanProps[key] = val;
      } else {
        cleanProps[key] = sanitize(val);
      }
    } else if (val && typeof val === 'object') {
      cleanProps[key] = sanitizeObject(val);
    } else if (typeof val === 'boolean' || typeof val === 'number') {
      cleanProps[key] = val;
    } else if (val === null) {
      cleanProps[key] = null;
    }
  }
  return cleanProps;
};

/**
 * Sanitizes URLs using an explicit protocol allowlist (http, https, mailto, tel, blob, and relative URLs).
 */
export const sanitizeUrl = (url: any): string => {
  if (typeof url !== 'string') return '#';
  
  const trimmedUrl = url.trim();
  if (!trimmedUrl) return '#';

  // Strip ASCII control characters and whitespace before scheme checks to block java\tscript: bypasses
  const normalizedForCheck = trimmedUrl.replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!normalizedForCheck) return '#';

  // Allow safe relative paths & hash fragments
  if (
    normalizedForCheck.startsWith('/') && !normalizedForCheck.startsWith('//') ||
    normalizedForCheck.startsWith('./') ||
    normalizedForCheck.startsWith('../') ||
    normalizedForCheck.startsWith('#') ||
    normalizedForCheck.startsWith('?')
  ) {
    return trimmedUrl;
  }

  try {
    const origin = typeof window !== 'undefined' && window.location ? window.location.origin : 'http://localhost';
    const parsed = new URL(trimmedUrl, origin);
    const protocol = parsed.protocol.toLowerCase();

    if (!ALLOWED_URL_PROTOCOLS.has(protocol)) {
      return '#';
    }
    // Reject protocol-relative bypasses like //evil.com if caller intended relative? Keep standard http/https.
    return trimmedUrl;
  } catch {
    return '#';
  }
};
