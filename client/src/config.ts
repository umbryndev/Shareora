// Centralized Site & Brand Configuration
// Defaults are brand-neutral. Override via build-time VITE_* env vars or runtime settings.

export interface SiteConfiguration {
  appName: string;
  displayName: string;
  shortName: string;
  tagline: string;
  seoDescription: string;
  companyName: string;
  copyright: string;
  supportEmail: string;
  defaultDomain: string;
  favicon: string;
  logo: string;
  colors: {
    primary: string;
    accent: string;
  };
  social: {
    twitter: string;
    github: string;
    website: string;
  };
}

export const SITE_CONFIG_STORAGE_KEY = 'app.siteConfiguration';

export const DEFAULT_SITE_CONFIG: SiteConfiguration = {
  appName: import.meta.env.VITE_APP_NAME || 'P2P File Share',
  displayName: import.meta.env.VITE_DISPLAY_NAME || 'P2P File Share',
  shortName: import.meta.env.VITE_SHORT_NAME || 'FileShare',
  tagline: import.meta.env.VITE_TAGLINE || 'Cross-Platform P2P Folder Sharing',
  seoDescription: import.meta.env.VITE_SEO_DESCRIPTION || 'Real-time peer-to-peer folder and file sharing.',
  companyName: import.meta.env.VITE_COMPANY_NAME || 'Workspace',
  copyright: import.meta.env.VITE_COPYRIGHT || '',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || '',
  defaultDomain: import.meta.env.VITE_DEFAULT_DOMAIN || '',
  favicon: import.meta.env.VITE_FAVICON || '',
  logo: import.meta.env.VITE_LOGO || '',
  colors: {
    primary: import.meta.env.VITE_COLOR_PRIMARY || '',
    accent: import.meta.env.VITE_COLOR_ACCENT || '',
  },
  social: {
    twitter: import.meta.env.VITE_TWITTER_URL || '',
    github: import.meta.env.VITE_GITHUB_URL || '',
    website: import.meta.env.VITE_WEBSITE_URL || '',
  },
};

function strOrDefault(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function sanitizeSafeUrl(value: unknown, fallback: string, allowDataImage = false): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (allowDataImage && /^data:image\/(?:png|jpeg|jpg|gif|webp|x-icon|svg\+xml);/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function loadSiteConfiguration(): SiteConfiguration {
  try {
    const raw = localStorage.getItem(SITE_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_SITE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SiteConfiguration>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_SITE_CONFIG;
    return {
      appName: strOrDefault(parsed.appName, DEFAULT_SITE_CONFIG.appName),
      displayName: strOrDefault(parsed.displayName, DEFAULT_SITE_CONFIG.displayName),
      shortName: strOrDefault(parsed.shortName, DEFAULT_SITE_CONFIG.shortName),
      tagline: strOrDefault(parsed.tagline, DEFAULT_SITE_CONFIG.tagline),
      seoDescription: strOrDefault(parsed.seoDescription, DEFAULT_SITE_CONFIG.seoDescription),
      companyName: strOrDefault(parsed.companyName, DEFAULT_SITE_CONFIG.companyName),
      copyright: strOrDefault(parsed.copyright, DEFAULT_SITE_CONFIG.copyright),
      supportEmail: strOrDefault(parsed.supportEmail, DEFAULT_SITE_CONFIG.supportEmail),
      defaultDomain: strOrDefault(parsed.defaultDomain, DEFAULT_SITE_CONFIG.defaultDomain),
      favicon: sanitizeSafeUrl(parsed.favicon, DEFAULT_SITE_CONFIG.favicon, true),
      logo: sanitizeSafeUrl(parsed.logo, DEFAULT_SITE_CONFIG.logo, true),
      colors: {
        primary: strOrDefault(parsed.colors?.primary, DEFAULT_SITE_CONFIG.colors.primary),
        accent: strOrDefault(parsed.colors?.accent, DEFAULT_SITE_CONFIG.colors.accent),
      },
      social: {
        twitter: sanitizeSafeUrl(parsed.social?.twitter, DEFAULT_SITE_CONFIG.social.twitter),
        github: sanitizeSafeUrl(parsed.social?.github, DEFAULT_SITE_CONFIG.social.github),
        website: sanitizeSafeUrl(parsed.social?.website, DEFAULT_SITE_CONFIG.social.website),
      },
    };
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

export function saveSiteConfiguration(config: SiteConfiguration): void {
  try {
    localStorage.setItem(SITE_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Storage unavailable
  }
}

export function resetSiteConfiguration(): SiteConfiguration {
  try {
    localStorage.removeItem(SITE_CONFIG_STORAGE_KEY);
  } catch {
    // Storage unavailable
  }
  return DEFAULT_SITE_CONFIG;
}

let defaultFaviconHref: string | null = null;

export function applySiteConfigurationToDom(config: SiteConfiguration): void {
  if (typeof document === 'undefined') return;

  const title = config.tagline
    ? `${config.displayName} — ${config.tagline}`
    : config.displayName;
  document.title = title;

  let metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!metaDesc) {
    metaDesc = document.createElement('meta');
    metaDesc.name = 'description';
    document.head.appendChild(metaDesc);
  }
  metaDesc.content = config.seoDescription;

  const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (iconLink) {
    if (defaultFaviconHref === null) {
      defaultFaviconHref = iconLink.href;
    }
    iconLink.href = sanitizeSafeUrl(config.favicon, '', true) || defaultFaviconHref;
  }

  const rootStyle = document.documentElement.style;
  if (config.colors.primary.trim()) {
    rootStyle.setProperty('--brand-primary', config.colors.primary.trim());
  } else {
    rootStyle.removeProperty('--brand-primary');
  }
  if (config.colors.accent.trim()) {
    rootStyle.setProperty('--brand-accent', config.colors.accent.trim());
  } else {
    rootStyle.removeProperty('--brand-accent');
  }
}

// Browser-visible deployment settings. Vite embeds VITE_ values at build time.
export const configuredServiceUrl = import.meta.env.VITE_SERVICE_URL?.trim() || '';
export const configuredApiUrl = (() => {
  const explicit = (import.meta.env.VITE_API_URL?.trim() || '')
    .replace(/\/api\/?$/i, '')
    .replace(/\/+$/, '');
  if (explicit) return explicit;
  if (configuredServiceUrl) {
    try {
      const parsed = new URL(configuredServiceUrl);
      parsed.protocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
      parsed.pathname = '';
      parsed.search = '';
      parsed.hash = '';
      return parsed.toString().replace(/\/+$/, '');
    } catch {
      // Ignore malformed service URL
    }
  }
  return '';
})();

export function getServiceUrl(): string {
  if (configuredServiceUrl) return configuredServiceUrl;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const { host, hostname, port } = window.location;
  if (!port || port === '80' || port === '443' || port === (import.meta.env.VITE_DEV_PORT || '5173')) {
    return `${protocol}//${host}/ws`;
  }
  return `${protocol}//${hostname}:${import.meta.env.VITE_DEV_BACKEND_PORT || '4000'}`;
}

export function getSessionApiUrl(sessionId: string): string {
  return `${configuredApiUrl}/api/sessions/${encodeURIComponent(sessionId)}`;
}
