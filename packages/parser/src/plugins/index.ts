import { ConvPlugin } from '../plugin';
import { edit } from './edit';
import { effects } from './effects';
import { slides } from './slides';
import { source } from './source';
import { speakers } from './speakers';
import { video } from './video';

export { ASPECTS, AUTO, CAPTIONS, CORNERS, EASES, edit, FOLLOWS, JOINS, keysOf, LOOK_MARKS, Moving, offsetKeys, PLACES, SOUNDS } from './edit';
export { effects, EffectsOptions } from './effects';
export { slides } from './slides';
export { source } from './source';
export { SPEAKER_WIDGETS, speakers } from './speakers';
export { video } from './video';

/** The plugins `parse` uses when none are given. */
export const defaultPlugins: ConvPlugin[] = [effects(), slides(), source(), speakers(), video(), edit()];
