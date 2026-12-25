import { scalar, type Client } from '../db/transaction.ts'
export type Profile = {
  id: string
  revision: string
  roles: string[]
  locations: string[]
  confirmed: boolean
  consent: number | null
}
export const readProfile = (db: Client) =>
  scalar<Profile | null>(db, 'SELECT repository.profile() AS value')
export const saveProfile = (
  db: Client,
  profile: Pick<Profile, 'id' | 'revision' | 'roles' | 'locations'> & {
    consent: boolean
    recipient: string | null
  }
) =>
  scalar<Profile>(db, 'SELECT repository.save_profile($1,$2,$3,$4,$5,$6) AS value', [
    profile.id,
    profile.revision,
    profile.roles,
    profile.locations,
    profile.consent,
    profile.recipient
  ])
export const replaceResume = (
  db: Client,
  p: Pick<Profile, 'id' | 'revision'>,
  file: { id: string; size: number; sha256: string } | null
) =>
  scalar<string | null>(db, 'SELECT repository.replace_resume($1,$2,$3,$4,$5) AS value', [
    p.id,
    p.revision,
    file?.id ?? null,
    file?.size ?? null,
    file?.sha256 ?? null
  ])
