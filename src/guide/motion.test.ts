import { expect, test } from 'vitest';
import { HANDOVER, LANDED, Motion, poseAt, STEPS, type Pose } from './motion';

const FRAME = 1 / 60;
const numbers = ({ trips, ...rest }: Pose) => rest;
/** The largest step that any part of the drawing makes from one picture to the next. */
const jump = (a: Pose, b: Pose) => Math.max(...Object.entries(numbers(a)).map(([key, value]) => Math.abs(value - numbers(b)[key as 'lift'])));

test.each([0.05, 0.2, 0.9, 1.6, 7, 11])('nothing jumps for somebody who taps every %s seconds', (pause) => {
  const motion = new Motion();
  let before = motion.pose;
  for (let step = 1; step < STEPS; step++) {
    for (let t = 0; t < pause; t += FRAME) {
      motion.pass(FRAME);
      expect(jump(before, motion.pose)).toBeLessThan(0.6);
      before = motion.pose;
    }
    motion.next();
    expect(jump(before, motion.pose)).toBeLessThan(1e-9);
  }
});

test('a phone that was on its way fades out where it is', () => {
  const motion = new Motion();
  motion.next();
  motion.pass(5);
  const [{ turned }] = motion.pose.trips;
  motion.next();
  expect(motion.pose.trips[0]).toMatchObject({ turned, phone: 1 });
  motion.pass(HANDOVER / 2);
  expect(motion.pose.trips[0].turned).toBe(turned);
  expect(motion.pose.trips[0].phone).toBeCloseTo(0.5);
  motion.pass(HANDOVER);
  expect(motion.pose.trips).toHaveLength(1);
});

test('the last step stays the last', () => {
  const motion = new Motion();
  for (let i = 0; i < 9; i++) motion.next();
  expect(motion.step).toBe(STEPS - 1);
});

test('without motion every step is one picture', () => {
  const motion = new Motion(true);
  motion.next();
  const { pose } = motion;
  motion.pass(3);
  expect(motion.pose).toEqual(pose);
  expect(pose.first).toBeGreaterThan(1);
});

test('the page is dark until the words are there', () => {
  expect(poseAt(0, 0.6)).toMatchObject({ table: 0, ball: 0 });
});

test('the ball ends up on the table and lies the other way in the end', () => {
  expect(poseAt(0, LANDED)).toMatchObject({ ball: 1, lift: 0 });
  expect(poseAt(2, 4).tip).toBeCloseTo(Math.PI);
});
