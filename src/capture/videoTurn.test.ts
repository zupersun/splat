import { expect, it } from 'vitest';
import type { Turned } from '../device/quarters';
import { VideoTurn } from './videoTurn';

const camera = { width: 1080, height: 1920, label: '' };
const tall = { videoWidth: 1080, videoHeight: 1920 };
const wide = { videoWidth: 1920, videoHeight: 1080 };
const LEFT: [number, number, number] = [1, 0, 0]; // Rolled anticlockwise, so up is to the right.
const RIGHT: [number, number, number] = [-1, 0, 0];

it('leaves the picture alone while nothing turns', () => {
  const turn = new VideoTurn(camera);
  expect(turn.read(tall, 0, 0)).toBe('steady');
  expect(turn.turned).toBe(0);
});

it('turns the picture back after the page has turned, once both have settled', () => {
  const turn = new VideoTurn(camera);
  turn.read(tall, 0, 0);
  // The page turns first, and the picture a moment later.
  expect(turn.read(tall, 90, 1000)).toBe('turning');
  expect(turn.read(wide, 90, 1300)).toBe('turning');
  expect(turn.read(wide, 90, 1600)).toBe('turning');
  expect(turn.read(wide, 90, 1800)).toBe('steady');
  expect(turn.turned).toBe(90);
  // Straight to the other side, without a change of shape.
  expect(turn.read(wide, 270, 3000)).toBe('turning');
  expect(turn.read(wide, 270, 3500)).toBe('steady');
  expect(turn.turned).toBe(270);
});

it('leaves a picture alone that did not turn with the page', () => {
  const turn = new VideoTurn(camera);
  turn.read(tall, 0, 0);
  turn.read(tall, 90, 1000);
  expect(turn.read(tall, 90, 2000)).toBe('steady');
  expect(turn.turned).toBe(0);
});

it('asks the motion sensor which way the phone was turned, and the page only without an answer', () => {
  const turnedBy = (page: Turned, up?: [number, number, number]) => {
    const turn = new VideoTurn(camera);
    turn.read(wide, page, 0, up);
    return turn.turned;
  };
  expect([turnedBy(0, LEFT), turnedBy(0, RIGHT), turnedBy(270, LEFT)]).toEqual([90, 270, 90]);
  // Lying flat, it cannot tell.
  expect([turnedBy(270, [0.1, 0.1, -0.99]), turnedBy(270), turnedBy(90)]).toEqual([270, 270, 90]);
});

it('keeps to its answer while the phone rolls on and the page does not follow', () => {
  const turn = new VideoTurn(camera);
  turn.read(wide, 90, 0, LEFT);
  expect(turn.read(wide, 90, 5000, RIGHT)).toBe('steady');
  expect(turn.turned).toBe(90);
});

it('says so when the pictures are really of another kind', () => {
  const turn = new VideoTurn(camera);
  turn.read(tall, 0, 0);
  const other = { videoWidth: 640, videoHeight: 480 };
  expect(turn.read(other, 0, 100)).toBe('turning');
  expect(turn.read(other, 0, 600)).toBe('other');
});
