import './layouts.css';
import * as starting from './StartingLayout.tsx';
import * as intermission from './IntermissionLayout.tsx';
import * as ending from './EndingLayout.tsx';
import * as talk from './TalkLayout.tsx';
import * as game from './GameLayout.tsx';
import * as alert from './AlertLayout.tsx';
import * as chat from './ChatLayout.tsx';

// scenes.json `layout` name -> { Layout, ground, copy }
export const LAYOUTS = { starting, intermission, ending, talk, game, alert, chat };
