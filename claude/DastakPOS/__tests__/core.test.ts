import { formatPaisa, taxOn, toPaisa } from '../src/utils/money';
import { tracksStock } from '../src/utils/business';

test('money', () => {
  expect(toPaisa('1,250.5')).toBe(125050);
  expect(() => toPaisa('12.345')).toThrow();
  expect(formatPaisa(125050)).toBe('Rs 1,250.50');
  expect(taxOn(100000, 1600)).toBe(16000);
  expect(taxOn(99999, 800)).toBe(8000);
});

test('stock rule', () => {
  expect(tracksStock('food', null)).toBe(false);
  expect(tracksStock('food', true)).toBe(true);
  expect(tracksStock('retail', null)).toBe(true);
});
