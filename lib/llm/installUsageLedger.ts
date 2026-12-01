/**
 * Side-effect import: installs the OpenAI usage ledger (see usageLedger.ts).
 * Import it FIRST in an entry script. Imports are hoisted, so a call in the
 * script body would run after every other module (and its OpenAI clients)
 * had already loaded.
 */
import { installUsageLedger } from './usageLedger';

installUsageLedger();
