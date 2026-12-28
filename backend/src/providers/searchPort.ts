// Type boundary only. The foundation has no configured routes or external calls.
export interface SearchPort {
  readonly providerId: string
  readonly capabilities: ReadonlySet<string>
  search(query: string, signal: AbortSignal): Promise<readonly { url: string }[]>
}
