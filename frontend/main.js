/* Frontend Composition Root — wires deep Planner and Translate modules at their clean seam. */
import { createTranslateModule } from './modules/translate/index.js';
import { bootPlanner } from './modules/planner/app.js';

bootPlanner({ createTranslateModule });
