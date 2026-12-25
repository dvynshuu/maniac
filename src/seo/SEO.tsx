import { useEffect } from 'react';
import {
  SITE_URL,
  SITE_NAME,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  TWITTER_HANDLE
} from './constants';

function setMetaTag(attributeName: string, attributeValue: string, content: string) {
  let element = document.querySelector(`meta[${attributeName}="${attributeValue}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attributeName, attributeValue);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function setLinkTag(rel: string, href?: string | null, extraAttrs: Record<string, string> = {}) {
  const selector = extraAttrs.hreflang
    ? `link[rel="${rel}"][hreflang="${extraAttrs.hreflang}"]`
    : `link[rel="${rel}"]`;
  let link = document.querySelector(selector);
  if (!href) {
    if (link) link.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', rel);
    Object.entries(extraAttrs).forEach(([k, v]) => link!.setAttribute(k, v));
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function setJsonLd(data: any) {
  const scriptId = 'maniac-json-ld';
  let script = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (!data) {
    if (script) script.remove();
    return;
  }
  if (!script) {
    script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

interface SEOProps {
  title?: string;
  description?: string;
  canonical?: string | null;
  robots?: string;
  ogImage?: string;
  ogImageAlt?: string;
  ogType?: string;
  structuredData?: any;
}

/**
 * SEO Component for React Routes.
 * Updates DOM head elements with route-specific metadata, canonical, hreflang,
 * Open Graph, Twitter/X Card, and Schema.org JSON-LD Structured Data.
 */
export default function SEO({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESCRIPTION,
  canonical = SITE_URL,
  robots = 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
  ogImage = DEFAULT_OG_IMAGE,
  ogImageAlt,
  ogType = 'website',
  structuredData = null
}: SEOProps) {
  useEffect(() => {
    const resolvedAlt = ogImageAlt || title;
    const isIndexable = !robots.toLowerCase().includes('noindex');

    // 1. Document Title
    document.title = title;

    // 2. Meta Description & Robots
    setMetaTag('name', 'description', description);
    setMetaTag('name', 'robots', robots);
    setMetaTag('name', 'googlebot', robots);
    setMetaTag('name', 'author', SITE_NAME);
    setMetaTag('name', 'application-name', SITE_NAME);

    // 3. Canonical & Hreflang
    setLinkTag('canonical', canonical);
    if (canonical && isIndexable) {
      setLinkTag('alternate', canonical, { hreflang: 'en' });
      setLinkTag('alternate', canonical, { hreflang: 'x-default' });
    } else {
      setLinkTag('alternate', null, { hreflang: 'en' });
      setLinkTag('alternate', null, { hreflang: 'x-default' });
    }

    // 4. Open Graph
    setMetaTag('property', 'og:type', ogType);
    setMetaTag('property', 'og:title', title);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:url', canonical || SITE_URL);
    setMetaTag('property', 'og:site_name', SITE_NAME);
    setMetaTag('property', 'og:locale', 'en_US');
    setMetaTag('property', 'og:image', ogImage);
    setMetaTag('property', 'og:image:type', 'image/png');
    setMetaTag('property', 'og:image:width', '1200');
    setMetaTag('property', 'og:image:height', '630');
    setMetaTag('property', 'og:image:alt', resolvedAlt);

    // 5. Twitter / X Card
    setMetaTag('name', 'twitter:card', 'summary_large_image');
    setMetaTag('name', 'twitter:site', TWITTER_HANDLE);
    setMetaTag('name', 'twitter:creator', TWITTER_HANDLE);
    setMetaTag('name', 'twitter:title', title);
    setMetaTag('name', 'twitter:description', description);
    setMetaTag('name', 'twitter:image', ogImage);
    setMetaTag('name', 'twitter:image:alt', resolvedAlt);

    // 6. JSON-LD Structured Data
    setJsonLd(structuredData);
  }, [title, description, canonical, robots, ogImage, ogImageAlt, ogType, structuredData]);

  return null;
}
