import { ExtractedContext, ExtractedEndpoint } from "./extractor";

export function simplifySchemaToTs(schema: any, indent = 0): string {
  if (!schema) return "unknown";
  if (schema.$ref) return schema.$ref.split("/").pop()!;
  if (schema.allOf && Array.isArray(schema.allOf)) {
    return schema.allOf
      .map((s: any) => simplifySchemaToTs(s, indent))
      .join(" & ");
  }
  if (schema.oneOf && Array.isArray(schema.oneOf)) {
    return schema.oneOf
      .map((s: any) => simplifySchemaToTs(s, indent))
      .join(" | ");
  }
  if (schema.anyOf && Array.isArray(schema.anyOf)) {
    return schema.anyOf
      .map((s: any) => simplifySchemaToTs(s, indent))
      .join(" | ");
  }
  if (schema.type === "array") {
    return `${simplifySchemaToTs(schema.items, indent)}[]`;
  }
  if (schema.enum) {
    return schema.enum.map((v: any) => JSON.stringify(v)).join(" | ");
  }
  if (schema.type === "integer" || schema.type === "number") return "number";
  if (schema.type === "boolean") return "boolean";
  if (schema.type === "string") return "string";

  if (schema.type === "object" || schema.properties) {
    const required = new Set(schema.required || []);
    const pad = "  ".repeat(indent + 1);
    const closePad = "  ".repeat(indent);
    const props = Object.entries<any>(schema.properties || {}).map(
      ([key, prop]) => {
        const opt = required.has(key) ? "" : "?";
        return `${pad}${key}${opt}: ${simplifySchemaToTs(prop, indent + 1)};`;
      },
    );
    if (props.length === 0) return "Record<string, any>";
    return `{\n${props.join("\n")}\n${closePad}}`;
  }

  return "any";
}

export function formatSingleEndpoint(ep: ExtractedEndpoint): string {
  const id = `${ep.method} ${ep.path}`;
  const lines: string[] = [`<!-- @endpoint: ${id} -->`, `### \`${id}\``];

  if (ep.summary) lines.push(ep.summary);

  if (ep.parameters.length > 0) {
    lines.push("\n**Parameters:**");
    ep.parameters.forEach((p) => {
      const paramSchema = p.schema || p;
      lines.push(
        `- \`${p.name}\` (${p.in}${p.required ? ", required" : ""}): \`${simplifySchemaToTs(paramSchema)}\``,
      );
    });
  }

  const reqSchema =
    ep.requestBody?.content?.["application/json"]?.schema ||
    ep.parameters.find((p: any) => p.in === "body")?.schema;

  if (reqSchema) {
    lines.push(`\n**Request Body:** \`${simplifySchemaToTs(reqSchema)}\``);
  }

  const okRes =
    ep.responses?.["200"] || ep.responses?.["201"] || ep.responses?.default;
  const resSchema =
    okRes?.content?.["application/json"]?.schema || okRes?.schema;
  if (resSchema) {
    lines.push(`\n**Response (200):** \`${simplifySchemaToTs(resSchema)}\``);
  }

  lines.push("\n---");
  lines.push(`<!-- @end-endpoint: ${id} -->`);
  return lines.join("\n");
}

export function formatToMarkdown(
  ctx: ExtractedContext,
  tags: string[],
): string {
  const lines: string[] = [
    `# API Context: ${ctx.title} (${tags.join(", ")})`,
    ctx.baseUrl ? `**Base URL:** \`${ctx.baseUrl}\`` : "",
    "",
    "## Endpoints",
    "",
  ];

  for (const ep of ctx.endpoints) {
    lines.push(formatSingleEndpoint(ep));
    lines.push("");
  }

  lines.push("## Data Models (Schemas)\n\n```typescript");
  for (const [name, schema] of Object.entries(ctx.schemas)) {
    lines.push(`// @schema: ${name}`);
    lines.push(`export interface ${name} ${simplifySchemaToTs(schema)}`);
    lines.push(`// @end-schema: ${name}\n`);
  }
  lines.push("```");

  return lines.filter((line) => line !== undefined).join("\n");
}
