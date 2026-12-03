import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isDirectVideoSource,
  isHttpVideoLink,
} from '../src/student/videoPresentation.ts';

test('links de páginas de vídeo podem ser abertos externamente sem serem enviados ao player nativo', () => {
  const youtubeUrl = 'https://www.youtube.com/watch?v=example';

  assert.equal(isHttpVideoLink(youtubeUrl), true);
  assert.equal(isDirectVideoSource(youtubeUrl), false);
  assert.equal(isDirectVideoSource('https://cdn.example.org/exercise.mp4?token=sample'), true);
  assert.equal(isDirectVideoSource('https://cdn.example.org/exercise.m3u8'), true);
  assert.equal(isHttpVideoLink('javascript:alert(1)'), false);
});
