import type { z } from 'zod'
import type {
  websiteFields,
  websiteDraft,
  websiteSource,
  websitePage,
  websiteResult,
  registrySetup
} from './index.js'

export type WebsiteFields = z.infer<typeof websiteFields>
export type WebsiteDraft = z.infer<typeof websiteDraft>
export type WebsiteSource = z.infer<typeof websiteSource>
export type WebsitePage = z.infer<typeof websitePage>
export type WebsiteResult = z.infer<typeof websiteResult>
export type RegistrySetup = z.infer<typeof registrySetup>
