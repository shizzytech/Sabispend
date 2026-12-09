export function extractTemplateVariables(text: string): string[] {
  const matches = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    matches.add(m[1]);
  }
  return Array.from(matches);
}

export function renderNotificationTemplate(
  templateText: string,
  variables: Record<string, string | number | null | undefined>
): string {
  return templateText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== null && String(val).length > 0 ? String(val) : full;
  });
}
