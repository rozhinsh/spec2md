import fs from "node:fs/promises";
import yaml from "js-yaml";
import * as p from "@clack/prompts";

export interface LoaderOptions {
  auth?: string;
  header?: string;
}

export type SpecFormat = "openapi" | "postman";

export function detectSpecFormat(rawSpec: any): SpecFormat {
  if (
    rawSpec?.info?._postman_id ||
    (typeof rawSpec?.info?.schema === "string" &&
      rawSpec.info.schema.includes("getpostman.com"))
  ) {
    return "postman";
  }
  return "openapi";
}

// تبدیل خودکار لینک Swagger UI به لینک فایل JSON
function normalizeSpecUrl(inputUrl: string): string {
  if (inputUrl.endsWith("/swagger/index.html")) {
    return inputUrl.replace("/swagger/index.html", "/swagger/v1/swagger.json");
  }
  if (inputUrl.endsWith("/swagger") || inputUrl.endsWith("/swagger/")) {
    return inputUrl.replace(/\/swagger\/?$/, "/swagger/v1/swagger.json");
  }
  return inputUrl;
}

function buildHeaders(options: LoaderOptions): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json, application/yaml, text/yaml",
    "User-Agent": "spec2md-cli",
  };

  if (options.auth) {
    const encoded = Buffer.from(options.auth).toString("base64");
    headers["Authorization"] = `Basic ${encoded}`;
  }

  if (options.header) {
    const [key, ...valueParts] = options.header.split(":");
    if (key && valueParts.length > 0) {
      headers[key.trim()] = valueParts.join(":").trim();
    }
  }

  return headers;
}

async function safeFetch(
  url: string,
  headers: Record<string, string>,
): Promise<Response> {
  try {
    return await fetch(url, { headers });
  } catch (err: any) {
    const reason =
      err?.cause?.code ||
      err?.cause?.message ||
      err?.message ||
      "Unknown network error";
    throw new Error(`Network request failed (${reason}) for ${url}`);
  }
}

export async function loadSwaggerSpec(
  source: string,
  options: LoaderOptions = {},
): Promise<any> {
  let rawContent: string;

  if (source.startsWith("http://") || source.startsWith("https://")) {
    const targetUrl = normalizeSpecUrl(source);
    if (targetUrl !== source) {
      p.log.info(`Detected Swagger UI URL, switching to: ${targetUrl}`);
    }

    let response = await safeFetch(targetUrl, buildHeaders(options));

    if (response.status === 401 && !options.auth) {
      p.log.warn(
        "This endpoint requires authentication (Username / Password).",
      );

      const username = await p.text({
        message: "Username:",
        validate: (val) => (!val ? "Username is required" : undefined),
      });
      if (p.isCancel(username)) process.exit(0);

      const password = await p.password({
        message: "Password:",
        validate: (val) => (!val ? "Password is required" : undefined),
      });
      if (p.isCancel(password)) process.exit(0);

      response = await safeFetch(
        targetUrl,
        buildHeaders({
          ...options,
          auth: `${String(username)}:${String(password)}`,
        }),
      );
    }

    if (!response.ok) {
      throw new Error(
        `Failed to fetch API spec (HTTP ${response.status}) from ${targetUrl}`,
      );
    }

    rawContent = await response.text();
  } else {
    rawContent = await fs.readFile(source, "utf-8");
  }

  if (
    rawContent.trimStart().startsWith("<!DOCTYPE") ||
    rawContent.trimStart().startsWith("<html")
  ) {
    throw new Error(
      "Received an HTML page instead of JSON/YAML. Please pass the direct swagger.json URL.",
    );
  }

  try {
    return JSON.parse(rawContent);
  } catch {
    return yaml.load(rawContent);
  }
}
