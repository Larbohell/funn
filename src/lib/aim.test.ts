import { describe, expect, it } from 'vitest';
import { aimKind, countKinds, guessAim } from './aim';

describe('aim', () => {
  it('reads buying until the user says renting', () => {
    expect(aimKind({ aim: 'ask' })).toBe('buy');
    expect(aimKind({ aim: 'buy' })).toBe('buy');
    expect(aimKind({ aim: 'rent' })).toBe('rent');
  });
  it('guesses only from homes of one kind', () => {
    expect(guessAim(countKinds([]))).toBeUndefined();
    expect(guessAim(countKinds([{ kind: 'rent' }, { kind: 'rent' }]))).toBe('rent');
    expect(guessAim(countKinds([{ kind: 'buy' }]))).toBe('buy');
    expect(guessAim(countKinds([{ kind: 'buy' }, { kind: 'rent' }]))).toBeUndefined();
  });
});
