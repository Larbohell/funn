/**
 * Product identity lives here and only here. Renaming the extension means
 * editing this file (plus the store descriptions in public/_locales).
 */
export const BRAND = {
  name: 'Funn',
  /**
   * Short id used for DOM attributes, element names and CSS prefixes. Kept
   * from the working name Boligbok: it is internal and never shown.
   */
  slug: 'boligbok',
  /** Firefox add-on id (kept from the working name). Changing it after publishing creates a new add-on. */
  geckoId: 'boligbok@boligbok.app',
} as const;
