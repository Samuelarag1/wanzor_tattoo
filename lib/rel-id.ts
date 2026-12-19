/** Id de una relación de Payload, venga como id (depth 0) o como documento. */
export function relId(value: unknown): string | null {
  if (value && typeof value === "object" && "id" in value) return (value as { id: string }).id
  return typeof value === "string" ? value : null
}
