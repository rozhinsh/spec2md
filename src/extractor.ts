export interface ExtractedEndpoint {
  path: string;
  method: string;
  summary: string;
  parameters: any[];
  requestBody?: any;
  responses: any;
}

export interface ExtractedContext {
  title: string;
  baseUrl: string;
  endpoints: ExtractedEndpoint[];
  schemas: Record<string, any>;
}

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);

export function collectRefs(obj: any, foundRefs: Set<string>) {
  if (!obj || typeof obj !== 'object') return;

  if (typeof obj.$ref === 'string') {
    const schemaName = obj.$ref.split('/').pop();
    if (schemaName) foundRefs.add(schemaName);
  }

  for (const value of Object.values(obj)) {
    collectRefs(value, foundRefs);
  }
}

export function resolveNestedSchemas(
  initialRefs: Set<string>,
  allSchemas: Record<string, any>
): Record<string, any> {
  const resolvedSchemas: Record<string, any> = {};
  const queue = Array.from(initialRefs);

  while (queue.length > 0) {
    const currentName = queue.shift()!;
    if (resolvedSchemas[currentName] || !allSchemas[currentName]) continue;

    const schemaDef = allSchemas[currentName];
    resolvedSchemas[currentName] = schemaDef;

    const nestedRefs = new Set<string>();
    collectRefs(schemaDef, nestedRefs);
    nestedRefs.forEach((ref) => {
      if (!resolvedSchemas[ref]) queue.push(ref);
    });
  }

  return resolvedSchemas;
}

export function extractFeatureContext(spec: any, selectedTags: string[]): ExtractedContext {
  const endpoints: ExtractedEndpoint[] = [];
  const usedSchemaNames = new Set<string>();
  const normalizedTags = selectedTags.map((t) => t.toLowerCase());

  for (const [path, methods] of Object.entries<any>(spec.paths || {})) {
    if (!methods || typeof methods !== 'object') continue;
    const sharedParams = Array.isArray(methods.parameters) ? methods.parameters : [];

    for (const [method, operation] of Object.entries<any>(methods)) {
      if (!HTTP_METHODS.has(method.toLowerCase()) || !operation) continue;

      const opTags: string[] = (operation.tags || ['General']).map((t: string) => t.toLowerCase());
      const isMatch =
        normalizedTags.length === 0 || opTags.some((tag) => normalizedTags.includes(tag));

      if (!isMatch) continue;

      const mergedParams = [...sharedParams, ...(operation.parameters || [])];

      endpoints.push({
        path,
        method: method.toUpperCase(),
        summary: operation.summary || operation.description || '',
        parameters: mergedParams,
        requestBody: operation.requestBody,
        responses: operation.responses || {},
      });

      collectRefs(operation, usedSchemaNames);
      collectRefs(mergedParams, usedSchemaNames);
    }
  }

  const allSchemas = spec.components?.schemas || spec.definitions || {};
  const resolvedSchemas = resolveNestedSchemas(usedSchemaNames, allSchemas);

  return {
    title: spec.info?.title || 'API Documentation',
    baseUrl: spec.servers?.[0]?.url || '',
    endpoints,
    schemas: resolvedSchemas,
  };
}
