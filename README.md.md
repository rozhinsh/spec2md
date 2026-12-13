# spec2md

> Turn API specs (**OpenAPI / Swagger**, **Postman**) into clean, token-optimized **Markdown** context for AI coding agents (**Claude Code**, **Cursor**, **Codex CLI**).

Instead of feeding massive raw JSON files into your LLM context window, `spec2md` extracts only the endpoints and nested TypeScript interfaces needed for your current feature—cutting token usage by up to 90%.

## Features

- **Feature-Scoped Extraction:** Filter endpoints by Swagger tags or Postman folders and automatically resolve nested `$ref` models.
- **Zero-Config Format Detection:** Supports OpenAPI 3.x / Swagger 2.0 (JSON & YAML) and Postman Collection v2.1 out of the box.
- **Built-in Auth Support:** Handles `401 Unauthorized` endpoints interactively in the terminal or via `--auth` / `OPENAPI_AUTH`.
- **Granular Sync (`sync --endpoint`):** Update a single endpoint in-place without overwriting the rest of your Markdown file.

## Roadmap

- [x] **API Specs:** OpenAPI / Swagger & Postman Collections (`spec2md api`)
- [ ] **Component Specs:** Scan React / Storybook components and extract prop tables (`spec2md components`)
- [ ] **Design Tokens:** Convert Tailwind / CSS variables into AI design guidelines (`spec2md tokens`)