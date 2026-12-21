import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plain } from '../../src/lib/home.js';

test('plain: a caption keeps the title, not what describes the copy', () => {
  const cases = { 'Wallop | NEW': 'Wallop', 'Greatest Hits 4LP': 'Greatest Hits', 'Tour De Force LP Vinyl Record For Sale': 'Tour De Force', '5SOS5 - LP': '5SOS5', 'Legend (180g) [Vinyl]': 'Legend', 'Benefit – EX': 'Benefit', 'Get A Grip - 2 LPs 180 Gr.': 'Get A Grip', 'II': 'II', 'Vinyl': 'Vinyl' };
  for (const [from, to] of Object.entries(cases)) assert.equal(plain(from), to);
});
