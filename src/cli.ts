#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import * as p from "@clack/prompts";
import { loadSwaggerSpec, detectSpecFormat } from "./loader";
import { extractFeatureContext } from "./extractor";
import { extractPostmanContext } from "./parsers/postman";
import { formatToMarkdown, formatSingleEndpoint } from "./formatter";
import { patchMarkdownBlock } from "./patcher";

const CONFIG_FILE = "spec2md.json";

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  const command = args[0] === "sync" ? "sync" : "init";
  const source =
    command === "init" && args[0] && !args[0].startsWith("--")
      ? args[0]
      : undefined;

  const getFlag = (name: string) => {
    const idx = args.indexOf(name);
    return idx !== -1 && args[idx + 1] ? args[idx + 1] : undefined;
  };

  return {
    command,
    source,
    auth: getFlag("--auth") || process.env.OPENAPI_AUTH,
    out: getFlag("--out"),
    tag: getFlag("--tag"),
    endpoint: getFlag("--endpoint"),
  };
}

function extractAvailableTags(
  rawSpec: any,
  format: "openapi" | "postman",
): string[] {
  const tags = new Set<string>();

  if (format === "postman") {
    const walk = (items: any[]) => {
      for (const item of items || []) {
        if (Array.isArray(item.item)) {
          tags.add(item.name);
          walk(item.item);
        }
      }
    };
    walk(rawSpec.item || []);
  } else {
    for (const methods of Object.values<any>(rawSpec.paths || {})) {
      for (const op of Object.values<any>(methods)) {
        (op?.tags || []).forEach((t: string) => tags.add(t));
      }
    }
  }

  return tags.size > 0 ? Array.from(tags) : ["General"];
}

async function run() {
  p.intro("spec2md — Token-optimized API context for AI agents");
  const opts = parseArgs(process.argv);

  if (opts.command === "sync") {
    let config: any;
    try {
      const rawCfg = await fs.readFile(CONFIG_FILE, "utf-8");
      config = JSON.parse(rawCfg);
    } catch {
      p.cancel(
        `Config file ${CONFIG_FILE} not found. Run init with a Swagger/Postman source first.`,
      );
      process.exit(1);
    }

    const spinner = p.spinner();
    spinner.start("Fetching latest API specification...");
    const rawSpec = await loadSwaggerSpec(config.source, { auth: opts.auth });
    const format = detectSpecFormat(rawSpec);
    spinner.stop("Specification loaded.");

    for (const [fileName, rule] of Object.entries<any>(config.contexts || {})) {
      const outPath = path.join(config.outDir || "./.ai/api", fileName);
      const ctx =
        format === "postman"
          ? extractPostmanContext(rawSpec, rule.tags || [])
          : extractFeatureContext(rawSpec, rule.tags || []);

      if (opts.endpoint) {
        const targetEp = ctx.endpoints.find(
          (e) =>
            `${e.method} ${e.path}`.toLowerCase() ===
            opts.endpoint!.toLowerCase(),
        );
        if (!targetEp) continue;

        const existingMd = await fs.readFile(outPath, "utf-8").catch(() => "");
        const singleEpMd = formatSingleEndpoint(targetEp);
        const { updated, status } = patchMarkdownBlock(
          existingMd,
          "endpoint",
          `${targetEp.method} ${targetEp.path}`,
          singleEpMd,
        );
        await fs.writeFile(outPath, updated, "utf-8");
        p.log.success(`${opts.endpoint} in ${outPath} (${status})`);
      } else {
        const fullMd = formatToMarkdown(ctx, rule.tags || []);
        await fs.mkdir(path.dirname(outPath), { recursive: true });
        await fs.writeFile(outPath, fullMd, "utf-8");
        p.log.success(`Updated ${outPath}`);
      }
    }

    p.outro("Sync completed.");
    return;
  }

  const source =
    opts.source ||
    ((await p.text({
      message:
        "Enter Swagger/OpenAPI URL or local file path (Swagger or Postman JSON):",
      placeholder: "https://api.example.com/swagger.json",
      validate: (v) => (!v ? "Source path or URL is required" : undefined),
    })) as string);

  if (p.isCancel(source)) process.exit(0);

  const rawSpec = await loadSwaggerSpec(source, { auth: opts.auth });
  const format = detectSpecFormat(rawSpec);
  const availableTags = extractAvailableTags(rawSpec, format);

  let selectedTags: string[];
  if (opts.tag) {
    selectedTags = opts.tag.split(",").map((t) => t.trim());
  } else {
    const picked = await p.multiselect({
      message: "Select features (Tags / Folders) to extract:",
      options: availableTags.map((t) => ({ value: t, label: t })),
      required: true,
    });
    if (p.isCancel(picked)) process.exit(0);
    selectedTags = picked as string[];
  }

  const outFile =
    opts.out ||
    `./.ai/api/${selectedTags
      .join("-")
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")}.md`;

  const ctx =
    format === "postman"
      ? extractPostmanContext(rawSpec, selectedTags)
      : extractFeatureContext(rawSpec, selectedTags);

  const markdown = formatToMarkdown(ctx, selectedTags);

  await fs.mkdir(path.dirname(outFile), { recursive: true });
  await fs.writeFile(outFile, markdown, "utf-8");

  const configData = {
    source,
    outDir: path.dirname(outFile),
    contexts: {
      [path.basename(outFile)]: { tags: selectedTags },
    },
  };
  await fs.writeFile(CONFIG_FILE, JSON.stringify(configData, null, 2), "utf-8");

  p.log.success(`Markdown generated: ${outFile}`);
  p.log.info(`Saved config to ${CONFIG_FILE} for future sync commands.`);
  p.outro("Ready for your AI agent!");
}

run().catch((err) => {
  p.log.error(err.message || "Unexpected error occurred");
  process.exit(1);
});
