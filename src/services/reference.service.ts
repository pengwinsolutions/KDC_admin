/**
 * Fixed vocabularies for filters and forms: cities, specialties, categories and
 * staff pick-lists. They are read synchronously because filter definitions are
 * built at module scope; when the backend arrives these become GET /v1/reference,
 * fetched once at startup. Screens import them from here, never from mock-data.
 */
export { ADMIN_MODULES, CITIES, MEDICINE_CATEGORIES, REVIEWERS, SPECIALTIES, SUPPORT_AGENTS, TEST_CATEGORIES } from '@/mock-data'
