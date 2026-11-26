'use client'
import { useStoreCaps } from './store-scope'

/**
 * The store's owner may adjust stock, see purchase costs and set reorder levels; employees may not (the server enforces it too).
 * In the KDC+ Store (admin panel) the same rights come with the `pharmacy.approve` permission.
 */
export const useIsOwner = () => useStoreCaps().manage
