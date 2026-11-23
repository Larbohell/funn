import { pick } from '../lib/explain';

/** What to call the two of them when they haven't typed their names. */
export const meLabel = () => pick(['Du', 'You']);
export const partnerLabel = () => pick(['Den andre', 'The other person']);
