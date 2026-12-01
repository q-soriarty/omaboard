// The page of `npm run dev`: the board on a store in memory that starts with the sample library. Wiring only.
import { sampleLibrary } from '@omaboard/core';
import { MemoryStore } from '@omaboard/store';
import { mountBoard } from './mount';

const root = document.getElementById('board');
if (root) void mountBoard(root, new MemoryStore({ initial: sampleLibrary }));
