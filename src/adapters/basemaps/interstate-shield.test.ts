import { expect, it, vi } from 'vitest';
import {
  INTERSTATE_SPRITE,
  resolveWalkingInterstateShield,
  WALKING_INTERSTATE_SPRITE,
} from './interstate-shield';

it('adds the slate and dusty-red sprite at the source resolution without changing the original', () => {
  const data = new Uint8Array([0, 51, 153, 255, 210, 0, 20, 128, 255, 255, 255, 255]);
  const getImage = vi.fn().mockReturnValue({ pixelRatio: 2, data: { width: 3, height: 1, data } });
  const map = { hasImage: vi.fn().mockReturnValue(false), getImage, addImage: vi.fn() };
  resolveWalkingInterstateShield(map, 'unrelated');
  expect(map.addImage).not.toHaveBeenCalled();
  resolveWalkingInterstateShield(map, WALKING_INTERSTATE_SPRITE);
  expect(getImage).toHaveBeenCalledWith(INTERSTATE_SPRITE);
  expect(map.addImage).toHaveBeenCalledWith(
    WALKING_INTERSTATE_SPRITE,
    {
      width: 3,
      height: 1,
      data: new Uint8Array([84, 101, 123, 255, 150, 86, 93, 128, 255, 255, 255, 255]),
    },
    { pixelRatio: 2 },
  );
  expect(data[0]).toBe(0);
});
