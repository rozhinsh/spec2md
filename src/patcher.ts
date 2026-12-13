export function patchMarkdownBlock(
  existingContent: string,
  markerType: 'endpoint' | 'schema',
  identifier: string,
  newBlockContent: string
): { updated: string; status: 'updated' | 'added' | 'unchanged' } {
  const startTag =
    markerType === 'endpoint'
      ? `<!-- @endpoint: ${identifier} -->`
      : `// @schema: ${identifier}`;

  const endTag =
    markerType === 'endpoint'
      ? `<!-- @end-endpoint: ${identifier} -->`
      : `// @end-schema: ${identifier}`;

  const wrappedNewBlock = newBlockContent.includes(startTag)
    ? newBlockContent.trim()
    : `${startTag}
${newBlockContent.trim()}
${endTag}`;

  const startIndex = existingContent.indexOf(startTag);
  const endIndex = existingContent.indexOf(endTag);

  if (startIndex !== -1 && endIndex !== -1) {
    const oldBlock = existingContent.slice(startIndex, endIndex + endTag.length);
    if (oldBlock === wrappedNewBlock) {
      return { updated: existingContent, status: 'unchanged' };
    }

    const updated =
      existingContent.slice(0, startIndex) +
      wrappedNewBlock +
      existingContent.slice(endIndex + endTag.length);

    return { updated, status: 'updated' };
  }

  return {
    updated: `${existingContent.trim()}

${wrappedNewBlock}
`,
    status: 'added',
  };
}
