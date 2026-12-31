export type SortDir = 'asc' | 'desc'

/** Query contract shared by every list endpoint: GET /v1/<resource>?q=&page=&limit=&sort=key:dir&<filter>=value */
export interface ListParams {
  q?: string
  page: number
  pageSize: number
  sort?: { key: string; dir: SortDir }
  filters?: Record<string, string | undefined>
}

export interface Paged<T> {
  rows: T[]
  total: number
  page: number
  pageSize: number
}

export interface Option {
  value: string
  label: string
  /** A heading in the dropdown, shown above the first option of each. */
  group?: string
}
