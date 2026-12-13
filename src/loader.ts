import fs from 'node:fs/promises';
import yaml from 'js-yaml';
import * as p from '@clack/prompts';

export interface LoaderOptions {
  auth?: string;
  header?: string;
}

export type SpecFormat = 'openapi' | 'postman';

export function detectSpecFormat(rawSpec: any): SpecFormat {
  if (
    rawSpec?.info?._postman_id ||
    (typeof rawSpec?.info?.schema === 'string' && rawSpec.info.schema.includes('getpostman.com'))
  ) {
    return 'postman';
  }
  return 'openapi';
}

function buildHeaders(options: LoaderOptions): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json, application/yaml, text/yaml',
  };

  if (options.auth) {
    const encoded = Buffer.from(options.auth).toString('base64');
    headers['Authorization'] = `Basic ${encoded}`;
  }

  if (options.header) {
    const [key, ...valueParts] = options.header.split(':');
    if (key && valueParts.length > 0) {
      headers[key.trim()] = valueParts.join(':').trim();
    }
  }

  return headers;
}

export async function loadSwaggerSpec(source: string, options: LoaderOptions = {}): Promise<any> {
  let rawContent: string;

  if (source.startsWith('http://') || source.startsWith('https://')) {
    let response = await fetch(source, { headers: buildHeaders(options) });

    if (response.status === 401 && !options.auth) {
      p.log.warn('This endpoint requires authentication (Username / Password).');

      const username = await p.text({
        message: 'Username:',
        validate: (val) => (!val ? 'Username is required' : undefined),
      });
      if (p.isCancel(username)) process.exit(0);

      const password = await p.password({
        message: 'Password:',
        validate: (val) => (!val ? 'Password is required' : undefined),
      });
      if (p.isCancel(password)) process.exit(0);

      response = await fetch(source, {
        headers: buildHeaders({ ...options, auth: `${String(username)}:${String(password)}` }),
      });
    }

    if (!response.ok) {
      throw new Error(`Failed to fetch API spec (HTTP ${response.status})`);
    }

    rawContent = await response.text();
  } else {
    rawContent = await fs.readFile(source, 'utf-8');
  }

  try {
    return JSON.parse(rawContent);
  } catch {
    return yaml.load(rawContent);
  }
}
