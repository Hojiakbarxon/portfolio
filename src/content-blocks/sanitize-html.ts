import sanitizeHtml from 'sanitize-html';

/**
 * Allow-list used for TEXT block HTML and project descriptions. Sanitization
 * happens on the backend when posts, events and projects are created or updated, so the stored HTML (and what the
 * public API returns) is already safe to render. Scripts, event handlers,
 * inline styles, iframes and javascript: URLs are removed.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'br',
    'hr',
    'blockquote',
    'pre',
    'code',
    'span',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'sub',
    'sup',
    'mark',
    'ul',
    'ol',
    'li',
    'a',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    code: ['class'],
  },
  allowedClasses: { code: [/^language-[a-z0-9#+-]+$/i] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: attribs.target === '_blank' ? { ...attribs, rel: 'noopener noreferrer' } : attribs,
    }),
  },
};

export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html, OPTIONS).trim();
}
