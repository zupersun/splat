import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Parallax, PARALLAX_MAX } from './parallax';

const FRAME = 1 / 60;
/** A phone held up at reading angle, then turned about its own axes. */
const phone = (yaw: number, pitch = 0) =>
  new Quaternion()
    .setFromAxisAngle(new Vector3(1, 0, 0), 1)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));

function hold(parallax: Parallax, reading: Quaternion, seconds: number, held = false) {
  for (let t = 0; t < seconds; t += FRAME) {
    parallax.read(reading, 0);
    parallax.step(FRAME, held);
  }
}

it('is still while the phone is still, however it is held', () => {
  const parallax = new Parallax();
  hold(parallax, phone(0.7), 1);
  expect(parallax.yaw).toBeCloseTo(0);
  expect(parallax.pitch).toBeCloseTo(0);
});

it('follows a small turn of the phone gently and within limits', () => {
  const parallax = new Parallax();
  hold(parallax, phone(0), 0.5);
  parallax.read(phone(0.1), 0);
  parallax.step(FRAME, false);
  expect(parallax.yaw).toBeLessThan(0.02);
  hold(parallax, phone(0.1), 0.4);
  expect(parallax.yaw).toBeGreaterThan(0.02);
  expect(Math.abs(parallax.pitch)).toBeLessThan(0.005);
  hold(parallax, phone(1.4), 0.5);
  expect(parallax.yaw).toBeLessThanOrEqual(PARALLAX_MAX);
});

it('swaps axes when the screen is sideways', () => {
  const parallax = new Parallax();
  parallax.read(phone(0), 90);
  parallax.step(FRAME, false);
  for (let i = 0; i < 24; i++) {
    parallax.read(phone(0.1), 90);
    parallax.step(FRAME, false);
  }
  expect(Math.abs(parallax.pitch)).toBeGreaterThan(0.02);
  expect(Math.abs(parallax.yaw)).toBeLessThan(0.005);
});

it('settles back to the middle when the phone is held at the new angle', () => {
  const parallax = new Parallax();
  hold(parallax, phone(0), 0.5);
  hold(parallax, phone(0.2), 20);
  expect(parallax.yaw).toBeCloseTo(0, 2);
});

it('freezes under a finger and does not jump when the finger lifts', () => {
  const parallax = new Parallax();
  hold(parallax, phone(0), 0.5);
  hold(parallax, phone(0.08), 0.4);
  const { yaw } = parallax;
  hold(parallax, phone(-0.6), 2, true);
  expect(parallax.yaw).toBe(yaw);
  parallax.read(phone(-0.6), 0);
  parallax.step(FRAME, false);
  expect(Math.abs(parallax.yaw - yaw)).toBeLessThan(0.01);
});
