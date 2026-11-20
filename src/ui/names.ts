import { pick } from '../lib/explain';

/** What to call the two buyers when they haven't typed their names. */
export const meLabel = () => pick(['Du', 'You']);
export const partnerLabel = () => pick(['Den andre', 'The other buyer']);
