export type WebsitePoliciesBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; text: string; level?: 3 }
  | { type: 'list'; style: 'bullet' | 'number'; items: string[] };

export type WebsitePoliciesDocument = {
  title: string;
  subtitle: string;
  sections: { id: string; title: string; blocks: WebsitePoliciesBlock[] }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBlock(value: unknown): value is WebsitePoliciesBlock {
  if (!isRecord(value) || typeof value.type !== 'string') return false;
  if (value.type === 'paragraph') return typeof value.text === 'string';
  if (value.type === 'heading') return typeof value.text === 'string';
  return value.type === 'list'
    && (value.style === 'bullet' || value.style === 'number')
    && Array.isArray(value.items)
    && value.items.every((item) => typeof item === 'string');
}

function isWebsitePoliciesDocument(value: unknown): value is WebsitePoliciesDocument {
  return isRecord(value)
    && typeof value.title === 'string'
    && typeof value.subtitle === 'string'
    && Array.isArray(value.sections)
    && value.sections.every((section) => isRecord(section)
      && typeof section.id === 'string'
      && typeof section.title === 'string'
      && Array.isArray(section.blocks)
      && section.blocks.every(isBlock));
}

export async function fetchWebsitePolicies(signal?: AbortSignal): Promise<WebsitePoliciesDocument> {
  const response = await fetch('/content/website-policies.json', { cache: 'no-store', signal });
  if (!response.ok) {
    throw new Error(`Website policies could not be loaded (${response.status} ${response.statusText}).`);
  }

  const data: unknown = await response.json();
  if (!isWebsitePoliciesDocument(data)) {
    throw new Error('Website policies have an invalid content format.');
  }
  return data;
}
