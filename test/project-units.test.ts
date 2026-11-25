import { describe, expect, it } from 'vitest';
import { factsFromUnits } from '../src/lib/finn/parse-listing';

const unit = (price: number, total: number, extra: object = {}) => ({ isSold: false, content: { priceSuggestion: price, totalPrice: total, usableAreaI: 80, bedrooms: 2, ...extra } });

describe('new-build project pages take the price from their units', () => {
  it('uses the one unit for sale, with the rest of the total as purchase costs', () => {
    expect(factsFromUnits({ units: [unit(15_000_000, 15_088_590, { usableAreaI: 128, bedrooms: 3 })] })).toEqual({ askingPrice: 15_000_000, totalPrice: 15_088_590, salesCosts: 88_590, area: 128, bedrooms: 3 });
  });
  it('takes the cheapest unit still for sale, like the search card', () => {
    const f = factsFromUnits({ units: [{ ...unit(4_000_000, 4_050_000), isSold: true }, unit(6_900_000, 7_073_590), unit(5_950_000, 6_000_090)] });
    expect(f.askingPrice).toBe(5_950_000);
  });
  it('leaves a large rest (likely shared debt) to the cost model', () => {
    expect(factsFromUnits({ units: [unit(3_400_000, 7_657_635)] }).salesCosts).toBeUndefined();
  });
  it('gives nothing when no unit has a price', () => {
    expect(factsFromUnits({ units: [] })).toEqual({});
    expect(factsFromUnits(undefined)).toEqual({});
  });
});
