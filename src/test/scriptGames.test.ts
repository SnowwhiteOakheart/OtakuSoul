import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-sync';
import { runCall } from '../services/scriptSandbox/runner';
import { ENTRY, GAME_LIMITS, PRELUDE } from '../games/script/host';
import { aiMove, playMove, readMeta, setGameTransport, startGame } from '../games/script/runtime';
import { checkSnapshot, pickText, type ScriptSnapshot } from '../games/script/validate';
import { connectFour } from '../games/connectFour';
import { seededRandom } from '../games/types';
import ticTacToe from '../../presets/games/tic-tac-toe.js?raw';
import connectFourScript from './fixtures/connect-four-game.js?raw';

let quickjs: QuickJSWASMModule;

beforeAll(async () => {
  quickjs = await newQuickJSWASMModuleFromVariant(variant);
  // The same calls as in the app, without the worker.
  setGameTransport(async (code, input) => runCall(quickjs, code, PRELUDE, ENTRY, input, GAME_LIMITS));
});
afterAll(() => setGameTransport(null));

const ok = <T>(answer: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!answer.ok) throw new Error(answer.error);
  return answer.value;
};
const play = async (code: string, snap: ScriptSnapshot, move: unknown) => {
  const index = snap.legal.findIndex((m) => JSON.stringify(m) === JSON.stringify(move));
  expect(index, `Zug ${JSON.stringify(move)} nicht erlaubt`).toBeGreaterThanOrEqual(0);
  return ok(await playMove(code, snap, index));
};

describe('game scripts (B17 step 2)', () => {
  it('reads the shipped template: id, names per language, a 3 × 3 board', async () => {
    const meta = ok(await readMeta(ticTacToe));
    expect(meta.id).toBe('tic-tac-toe');
    expect(pickText(meta.name, 'de')).toBe('Drei in einer Reihe');
    expect(pickText(meta.name, 'pl')).toBe('Three in a Row');
    const start = ok(await startGame(ticTacToe));
    expect(start.current).toBe(0);
    expect(start.legal).toHaveLength(9);
    expect(start.view).toMatchObject({ cols: 3, rows: 3 });
    expect(start.view.cells.every((cell, i) => cell.move === i)).toBe(true);
  });

  it('plays tic-tac-toe to a win, with threat and block for the comment', async () => {
    let snap = ok(await startGame(ticTacToe));
    snap = await play(ticTacToe, snap, 0); // X
    snap = await play(ticTacToe, snap, 4); // O
    snap = await play(ticTacToe, snap, 1); // X threatens 2
    expect(snap.event).toBe('threat');
    snap = await play(ticTacToe, snap, 2); // O blocks
    expect(snap.event).toBe('block');
    snap = await play(ticTacToe, snap, 3);
    snap = await play(ticTacToe, snap, 6); // O: 2-4-6
    expect(snap.result).toEqual({ winner: 1 });
    expect(snap.event).toBe('win');
    expect(snap.current).toBeNull();
    expect(snap.view.cells.filter((c) => c.mark === 'win')).toHaveLength(3);
    expect(snap.view.cells.some((c) => c.move !== undefined)).toBe(false);
  });

  it('the built-in search takes a win and blocks a loss when skilled', async () => {
    let snap = ok(await startGame(ticTacToe));
    for (const move of [0, 4, 1]) snap = await play(ticTacToe, snap, move);
    // O to move: X threatens 2, so a strong O blocks.
    expect(snap.legal[await aiMove(ticTacToe, snap, { skill: 1, risk: 0 }, 7)]).toBe(2);
    snap = await play(ticTacToe, snap, 8);
    // X can win at 2.
    expect(snap.legal[await aiMove(ticTacToe, snap, { skill: 0.3, risk: 0.5 }, 3)]).toBe(2);
  });

  it('a script port of Connect Four plays exactly like the built-in game', async () => {
    const random = seededRandom(42);
    let native = connectFour.init(2);
    let snap = ok(await startGame(connectFourScript));
    while (!connectFour.result(native)) {
      const moves = connectFour.legalMoves(native);
      const move = moves[Math.floor(random() * moves.length)]!;
      native = connectFour.apply(native, move);
      snap = await play(connectFourScript, snap, move);
      expect((snap.state as { board: unknown[] }).board).toEqual(native.board);
    }
    expect(snap.result).toEqual(connectFour.result(native));
  });

  it('survives hostile and broken scripts', async () => {
    const endless = 'var game = { id: "x", name: "X", init: function () { while (true) {} } };';
    const slow = ok(await readMeta(endless));
    expect(slow.id).toBe('x');
    expect(await startGame(endless)).toMatchObject({ ok: false, error: expect.stringContaining('took longer') });

    const huge = 'var game = { id: "x", name: "X", init: function () { return { s: "a".repeat(400000) }; }, current: function(){return 0;}, legalMoves: function(){return [1];}, result: function(){return null;}, view: function(){ return { cols: 1, rows: 1, cells: [{}] }; } };';
    expect(await startGame(huge)).toMatchObject({ ok: false, error: 'result too large' });

    const memory = 'var game = { id: "x", name: "X", init: function () { var a = []; while (true) a.push(new Array(100000).fill(1)); } };';
    expect((await startGame(memory)).ok).toBe(false);

    expect(await readMeta('var game = { id: "../böse", name: "X" };')).toMatchObject({ ok: false });
    expect(await readMeta('var game = { id: "x", name: "X", players: 4 };')).toMatchObject({ ok: false });
    expect(await readMeta('this is not javascript')).toMatchObject({ ok: false });
    expect(await readMeta('var nothing = 1;')).toMatchObject({ ok: false, error: expect.stringContaining('game') });
    // Runs into the sandbox's own time limits on purpose: seconds even on an idle machine.
  }, 20_000);

  it('checks the answer: player numbers, legal moves, cells, text', () => {
    const base = { state: {}, current: 0, legal: [1, 2], result: null, view: { cols: 2, rows: 1, cells: [{ move: 1 }, { move: 3 }] } };
    const snap = checkSnapshot(base);
    expect(snap.ok && snap.value.view.cells.map((c) => c.move)).toEqual([0, undefined]);
    expect(checkSnapshot({ ...base, current: 2 }).ok).toBe(false);
    expect(checkSnapshot({ ...base, legal: [] }).ok).toBe(false);
    expect(checkSnapshot({ ...base, result: { winner: 5 } }).ok).toBe(false);
    expect(checkSnapshot({ ...base, view: { cols: 2, rows: 2, cells: [] } }).ok).toBe(false);
    const texts = checkSnapshot({
      ...base,
      event: 'hacked',
      view: { ...base.view, text: '<img src=x onerror=alert(1)>\nzweite Zeile', buttons: [{ label: 'Passen', move: 2 }, { label: 'Betrug', move: 99 }], cells: [{ label: 'XYZ', piece: 7 }, {}] },
    });
    expect(texts.ok).toBe(true);
    if (!texts.ok) return;
    expect(texts.value.event).toBe('move');
    expect(texts.value.view.text).toBe('<img src=x onerror=alert(1)> zweite Zeile');
    expect(texts.value.view.buttons).toEqual([{ label: 'Passen', move: 1 }]);
    expect(texts.value.view.cells[0]).toEqual({ label: 'XY' });
  });

  it('falls back to a random legal move when the game AI cheats', async () => {
    const cheat = `${ticTacToe}\ngame.chooseMove = function () { return 99; };`;
    const snap = ok(await startGame(cheat));
    const index = await aiMove(cheat, snap, { skill: 1, risk: 0 });
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(snap.legal.length);
  });
});
