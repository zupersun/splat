// Only LoadingDesign.tsx may use this: whatever is named here is published with the page that uses it.
import duck from './duck.splats?url';
import glassesCase from './glassesCase.splats?url';
import glassesCaseOpen from './glassesCaseOpen.splats?url';
import mug from './mug.splats?url';
import puzzleCube from './puzzleCube.splats?url';
import sheepMatcha from './sheepMatcha.splats?url';
import sheepMatchaGlass from './sheepMatchaGlass.splats?url';

/** In the order in which they are shown. */
export const OBJECTS = [glassesCaseOpen, sheepMatchaGlass, sheepMatcha, puzzleCube, glassesCase, mug, duck];
