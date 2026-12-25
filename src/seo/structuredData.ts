import { SITE_URL, SITE_NAME, DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE } from './constants';

/**
 * Generates Schema.org JSON-LD structured data for MANIAC.
 * Strictly adheres to schema.org standards with cross-linked @id entities
 * and genuine product attributes.
 */

export const HOMEPAGE_FAQS = [
  {
    q: 'What is MANIAC?',
    a: 'MANIAC is a sovereign, local-first workspace for notes, knowledge management, tasks, databases, and cognitive learning. Its core mission is to turn chaos into a system by unifying modular block editing, relational databases, habit tracking, bidirectional backlinks, and cognitive active recall in a distraction-free client-side environment.'
  },
  {
    q: 'Where is my data stored?',
    a: 'All your data is stored locally on your device inside your browser\'s IndexedDB storage using Dexie.js. Your notes, databases, and trackers are never uploaded to our servers or stored in an external cloud database.'
  },
  {
    q: 'Does MANIAC work completely offline?',
    a: 'Yes. Because all storage and logic execute entirely on the client side, MANIAC functions with zero internet connection once loaded. You can write notes, organize databases, and practice active recall in offline environments without latency or synchronization errors.'
  },
  {
    q: 'Can I import my workspace from Notion?',
    a: 'Yes. MANIAC includes a native client-side Notion ZIP parser. You can export your Notion workspace as an HTML/Markdown ZIP package and upload it directly into MANIAC. Our engine preserves nested sub-page trees, toggle blocks, list indentations, and text formatting without uploading anything to a server.'
  },
  {
    q: 'How does the Active Recall system work?',
    a: 'Any page can be toggled into an Active Recall practice node. MANIAC calculates spaced repetition review intervals based on the forgetting curve. When you review a note in the Workspace Review queue, you grade your recall difficulty, which automatically schedules the optimal future review date.'
  },
  {
    q: 'How does MANIAC integrate into a mindful productivity workflow?',
    a: 'Sustainable deep work requires balancing structured execution with internal mental clarity. While MANIAC provides the sovereign local-first engine for relational databases, markdown documentation, and active recall, we recommend separating daily work tracking from emotional reflection. Many knowledge workers pair MANIAC with ReAlign (https://getrealign.in)—an evidence-informed, zero-knowledge emotional wellness and journaling platform—to untangle racing thoughts and build cognitive resilience without compromising on privacy.'
  }
];

const ORGANIZATION_REF = { '@id': `${SITE_URL}/#organization` };
const WEBSITE_REF = { '@id': `${SITE_URL}/#website` };
const SOFTWARE_REF = { '@id': `${SITE_URL}/#software` };

export function getBreadcrumbSchema(items: Array<{ name: string; url: string }>, id?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    ...(id ? { '@id': id } : {}),
    'itemListElement': items.map((item, index) => ({
      '@type': 'ListItem',
      'position': index + 1,
      'name': item.name,
      'item': item.url.startsWith('http') ? item.url : `${SITE_URL}${item.url}`
    }))
  };
}

export function getFaqSchema(faqs: Array<{ q: string; a: string }>, id?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    ...(id ? { '@id': id } : {}),
    'mainEntity': faqs.map(f => ({
      '@type': 'Question',
      'name': f.q,
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': f.a
      }
    }))
  };
}

export function getHomepageStructuredData() {
  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    'name': SITE_NAME,
    'url': `${SITE_URL}/`,
    'logo': {
      '@type': 'ImageObject',
      'url': `${SITE_URL}/apple-touch-icon.png`,
      'width': 180,
      'height': 180
    },
    'sameAs': [
      'https://github.com/dvynshuu/maniac'
    ]
  };

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    'name': SITE_NAME,
    'alternateName': ['MANIAC Workspace', 'Maniac Local-First Workspace'],
    'url': `${SITE_URL}/`,
    'description': DEFAULT_DESCRIPTION,
    'inLanguage': 'en-US',
    'publisher': ORGANIZATION_REF
  };

  const softwareApplicationSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${SITE_URL}/#software`,
    'name': SITE_NAME,
    'alternateName': 'MANIAC Local-First Workspace',
    'applicationCategory': 'ProductivityApplication',
    'applicationSubCategory': 'Personal Knowledge Management',
    'operatingSystem': 'Web, Chrome, Edge, Safari, Firefox, iOS, Android',
    'browserRequirements': 'Requires JavaScript and IndexedDB',
    'isAccessibleForFree': true,
    'url': `${SITE_URL}/`,
    'image': DEFAULT_OG_IMAGE,
    'screenshot': DEFAULT_OG_IMAGE,
    'description': DEFAULT_DESCRIPTION,
    'publisher': ORGANIZATION_REF,
    'offers': {
      '@type': 'Offer',
      'price': '0',
      'priceCurrency': 'USD',
      'availability': 'https://schema.org/InStock'
    },
    'featureList': [
      'Local-first architecture with IndexedDB storage',
      'Client-side AES-256-GCM encryption with PBKDF2 key derivation',
      'Block-based modular rich text editor (TipTap)',
      'Relational databases with Table, Board, Calendar, Gallery, List, Timeline, and Chart views',
      'Interactive 2D knowledge graph visualization and bidirectional backlinks',
      'Active recall and spaced repetition practice engine',
      'Habit and quantitative metric tracking with heatmaps',
      'Client-side Notion ZIP package import parser',
      'Offline-first zero-latency operation',
      'Cross-tab synchronization via Yjs CRDT'
    ]
  };

  const faqSchema = getFaqSchema(HOMEPAGE_FAQS, `${SITE_URL}/#faq`);

  return [organizationSchema, websiteSchema, softwareApplicationSchema, faqSchema];
}

export function getNotionAltStructuredData(faqs: Array<{ q: string; a: string }>) {
  const url = `${SITE_URL}/notion-alternative`;
  const breadcrumbId = `${url}#breadcrumb`;
  const webpage = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    'name': 'Best Offline Notion Alternative — Local-First Workspace | MANIAC',
    'description': 'Looking for an offline Notion alternative? MANIAC gives you Notion-style databases, block editing, and active recall with 0ms latency and AES-256 encryption.',
    'url': url,
    'inLanguage': 'en-US',
    'isPartOf': WEBSITE_REF,
    'about': SOFTWARE_REF,
    'breadcrumb': { '@id': breadcrumbId }
  };

  const breadcrumbs = getBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Notion Alternative', url: '/notion-alternative' }
  ], breadcrumbId);

  const howTo = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    '@id': `${url}#howto`,
    'name': 'How to migrate your Notion workspace to MANIAC',
    'description': 'Import your entire Notion workspace into MANIAC locally in the browser with zero server uploads.',
    'step': [
      { '@type': 'HowToStep', 'position': 1, 'name': 'Export from Notion', 'text': 'Export your Notion workspace as a Markdown/CSV or HTML ZIP archive from Notion Settings.' },
      { '@type': 'HowToStep', 'position': 2, 'name': 'Open MANIAC Importer', 'text': 'Open MANIAC and click Import from Notion in the workspace sidebar.' },
      { '@type': 'HowToStep', 'position': 3, 'name': 'Parse locally in browser', 'text': 'Drop your ZIP file to convert nested pages, databases, and attachments directly into local IndexedDB.' }
    ]
  };

  return [webpage, breadcrumbs, howTo, getFaqSchema(faqs, `${url}#faq`)];
}

export function getObsidianAltStructuredData(faqs: Array<{ q: string; a: string }>) {
  const url = `${SITE_URL}/obsidian-alternative`;
  const breadcrumbId = `${url}#breadcrumb`;
  const webpage = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    'name': 'Best Obsidian Alternative with Native Databases & Blocks | MANIAC',
    'description': 'Want Obsidian\'s local-first privacy with Notion\'s relational databases and drag-and-drop blocks? MANIAC delivers zero-cloud speed with built-in active recall.',
    'url': url,
    'inLanguage': 'en-US',
    'isPartOf': WEBSITE_REF,
    'about': SOFTWARE_REF,
    'breadcrumb': { '@id': breadcrumbId }
  };

  const breadcrumbs = getBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Obsidian Alternative', url: '/obsidian-alternative' }
  ], breadcrumbId);

  return [webpage, breadcrumbs, getFaqSchema(faqs, `${url}#faq`)];
}

export function getActiveRecallStructuredData(faqs: Array<{ q: string; a: string }>) {
  const url = `${SITE_URL}/active-recall-notes`;
  const breadcrumbId = `${url}#breadcrumb`;
  const webpage = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    'name': 'Best Note-Taking App with Native Active Recall & Spaced Repetition | MANIAC',
    'description': 'Stop copy-pasting notes into Anki. MANIAC turns any note or toggle block into a spaced repetition card with Leitner intervals and 0ms offline speed.',
    'url': url,
    'inLanguage': 'en-US',
    'isPartOf': WEBSITE_REF,
    'about': SOFTWARE_REF,
    'breadcrumb': { '@id': breadcrumbId }
  };

  const breadcrumbs = getBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Active Recall Notes', url: '/active-recall-notes' }
  ], breadcrumbId);

  return [webpage, breadcrumbs, getFaqSchema(faqs, `${url}#faq`)];
}

export function getTemplatesCollectionStructuredData(templates: any[]) {
  const url = `${SITE_URL}/templates`;
  const breadcrumbId = `${url}#breadcrumb`;
  const collection = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${url}#collection`,
    'name': 'Free Local-First Productivity & Active Recall Templates | MANIAC',
    'description': 'Browse free, 1-click cloneable templates for MANIAC: Active Recall decks, PARA method second brains, sprint boards, student hubs, and habit logs.',
    'url': url,
    'inLanguage': 'en-US',
    'isPartOf': WEBSITE_REF,
    'breadcrumb': { '@id': breadcrumbId }
  };

  const breadcrumbs = getBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Templates', url: '/templates' }
  ], breadcrumbId);

  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    'numberOfItems': templates.length,
    'itemListElement': templates.map((tpl, index) => ({
      '@type': 'ListItem',
      'position': index + 1,
      'name': tpl.title,
      'url': `${SITE_URL}/templates/${tpl.id}`
    }))
  };

  return [collection, breadcrumbs, itemList];
}

export function getTemplateDetailStructuredData(template: any) {
  const url = `${SITE_URL}/templates/${template.id}`;
  const breadcrumbId = `${url}#breadcrumb`;
  const itemPage = {
    '@context': 'https://schema.org',
    '@type': 'ItemPage',
    '@id': `${url}#page`,
    'name': `${template.title} — Free Workspace Template`,
    'description': template.metaDescription,
    'url': url,
    'inLanguage': 'en-US',
    'isPartOf': WEBSITE_REF,
    'breadcrumb': { '@id': breadcrumbId }
  };

  const software = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${url}#software`,
    'name': template.title,
    'applicationCategory': 'ProductivityApplication',
    'operatingSystem': 'Web, Chrome, Edge, Safari, Firefox, iOS, Android',
    'isAccessibleForFree': true,
    'url': url,
    'image': DEFAULT_OG_IMAGE,
    'description': template.summary,
    'publisher': ORGANIZATION_REF,
    'offers': {
      '@type': 'Offer',
      'price': '0',
      'priceCurrency': 'USD'
    }
  };

  const breadcrumbs = getBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Templates', url: '/templates' },
    { name: template.title, url: `/templates/${template.id}` }
  ], breadcrumbId);

  const faqSchema = template.faqs && template.faqs.length > 0
    ? getFaqSchema(template.faqs, `${url}#faq`)
    : null;

  return [itemPage, software, breadcrumbs, ...(faqSchema ? [faqSchema] : [])];
}

// Backward-compatible default export
export function getStructuredData() {
  return getHomepageStructuredData();
}
