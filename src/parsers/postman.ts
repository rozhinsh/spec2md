import { ExtractedContext, ExtractedEndpoint } from '../extractor';

function toPascalCase(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

function inferSchemaFromSample(
  sample: any,
  typeName: string,
  schemas: Record<string, any>
): any {
  if (sample === null || sample === undefined) return { type: 'any' };

  if (Array.isArray(sample)) {
    const firstItem = sample[0];
    return {
      type: 'array',
      items:
        firstItem !== undefined
          ? inferSchemaFromSample(firstItem, `${typeName}Item`, schemas)
          : { type: 'any' },
    };
  }

  if (typeof sample === 'object') {
    const properties: Record<string, any> = {};
    const required: string[] = [];

    for (const [key, value] of Object.entries(sample)) {
      required.push(key);
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        const nestedName = `${typeName}${toPascalCase(key)}`;
        properties[key] = inferSchemaFromSample(value, nestedName, schemas);
      } else {
        properties[key] = inferSchemaFromSample(value, typeName, schemas);
      }
    }

    schemas[typeName] = { type: 'object', properties, required };
    return { $ref: `#/components/schemas/${typeName}` };
  }

  if (typeof sample === 'number') {
    return { type: Number.isInteger(sample) ? 'integer' : 'number' };
  }

  return { type: typeof sample };
}

function safeJsonParse(raw?: string): any | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function parsePostmanUrl(urlObj: any): {
  path: string;
  baseUrl: string;
  parameters: any[];
} {
  const parameters: any[] = [];

  if (typeof urlObj === 'string') {
    const cleaned = urlObj.replace(/\{\{[^}]+\}\}/g, '').split('?')[0];
    return { path: cleaned || '/', baseUrl: '', parameters };
  }

  const baseUrl = Array.isArray(urlObj?.host) ? urlObj.host.join('.') : '';
  const rawSegments: string[] = Array.isArray(urlObj?.path) ? urlObj.path : [];

  const normalizedSegments = rawSegments.map((seg) => {
    if (seg.startsWith(':')) {
      const paramName = seg.slice(1);
      parameters.push({
        name: paramName,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      });
      return `{${paramName}}`;
    }
    return seg;
  });

  if (Array.isArray(urlObj?.query)) {
    for (const q of urlObj.query) {
      if (q.disabled) continue;
      parameters.push({
        name: q.key,
        in: 'query',
        required: false,
        schema: { type: 'string' },
      });
    }
  }

  return {
    path: '/' + normalizedSegments.join('/'),
    baseUrl,
    parameters,
  };
}

export function extractPostmanContext(
  collection: any,
  selectedTags: string[]
): ExtractedContext {
  const endpoints: ExtractedEndpoint[] = [];
  const schemas: Record<string, any> = {};
  const normalizedTags = selectedTags.map((t) => t.toLowerCase());
  let detectedBaseUrl = '';

  function traverseItems(items: any[], currentFolderPath: string[]) {
    for (const item of items || []) {
      if (Array.isArray(item.item)) {
        traverseItems(item.item, [...currentFolderPath, item.name]);
        continue;
      }

      if (!item.request) continue;

      const folderTags = currentFolderPath.length > 0 ? currentFolderPath : ['General'];
      const isMatch =
        normalizedTags.length === 0 ||
        folderTags.some((tag) => normalizedTags.includes(tag.toLowerCase()));

      if (!isMatch) continue;

      const method = (item.request.method || 'GET').toUpperCase();
      const { path, baseUrl, parameters } = parsePostmanUrl(item.request.url);
      if (!detectedBaseUrl && baseUrl) detectedBaseUrl = baseUrl;

      const baseTypeName = toPascalCase(`${method}_${item.name || path}`);

      let requestBody: any;
      const rawReqJson = safeJsonParse(item.request.body?.raw);
      if (rawReqJson !== undefined) {
        const reqSchema = inferSchemaFromSample(
          rawReqJson,
          `${baseTypeName}Request`,
          schemas
        );
        requestBody = {
          content: { 'application/json': { schema: reqSchema } },
        };
      }

      const responses: Record<string, any> = {};
      const okSample = (item.response || []).find(
        (r: any) => r.code === 200 || r.code === 201
      );
      const rawResJson = safeJsonParse(okSample?.body);
      if (rawResJson !== undefined) {
        const resSchema = inferSchemaFromSample(
          rawResJson,
          `${baseTypeName}Response`,
          schemas
        );
        responses[String(okSample.code || 200)] = {
          content: { 'application/json': { schema: resSchema } },
        };
      }

      endpoints.push({
        path,
        method,
        summary: item.name || item.request.description || '',
        parameters,
        requestBody,
        responses,
      });
    }
  }

  traverseItems(collection.item || [], []);

  return {
    title: collection.info?.name || 'Postman Collection API',
    baseUrl: detectedBaseUrl,
    endpoints,
    schemas,
  };
}
