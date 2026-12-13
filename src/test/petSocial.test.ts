import { describe, expect, it } from 'vitest';
import { PetBehavior, type PetCue } from '../components/companion/petBehavior';
import { WALK_PACE } from '../components/companion/petPhysics';
import { chooseScene, sameGround, sceneSteps, type PeerReport, type SocialKind } from '../components/companion/pet/petSocial';

const report = (x: number, over: Partial<PeerReport> = {}): PeerReport => ({
  x, y: 1000, width: 300, height: 440, scale: 1, support: null, free: true, temperament: 'curious', ...over,
});
const KINDS: SocialKind[] = ['greet', 'five', 'talk', 'sit', 'tag', 'shy'];
const SPAN: [number, number] = [0, 1900];

/** One pet on a line: the behaviour with feet that walk where it says. */
class Walker {
  readonly behavior: PetBehavior;
  goal: number | null = null;
  ready = -1;
  over = false;
  constructor(public x: number) {
    this.behavior = new PetBehavior(0, () => 0.5);
    this.behavior.setPhysics(true);
    this.behavior.setNature('curious', 'normal');
    this.behavior.setGrounded(true, 0);
  }
  tick(now: number): PetCue[] {
    const { frame, cues } = this.behavior.tick(now);
    for (const cue of cues) {
      if (cue.kind === 'walkTo') {
        this.goal = cue.x;
        this.behavior.goTo(now, cue.x < this.x ? -1 : 1);
      } else if (cue.kind === 'sync') this.ready = cue.n;
      else if (cue.kind === 'socialOver') this.over = true;
    }
    if (this.goal !== null && frame.walk) {
      const step = frame.walk * frame.pace * WALK_PACE * 440 * 0.1;
      if (Math.abs(this.goal - this.x) <= Math.abs(step)) {
        this.x = this.goal;
        this.goal = null;
        this.behavior.goalReached(now);
      } else this.x += step;
    }
    return cues;
  }
}

describe('petSocial', () => {
  it('keeps both inside their ground and waits at the same places', () => {
    for (const kind of KINDS) {
      for (const [a, b] of [[300, 900], [900, 300], [10, 60], [1890, 1800]] as const) {
        const steps = sceneSteps(kind, report(a), report(b), SPAN, () => 0.9)!;
        const syncs = (list: typeof steps.mine) => list.flatMap((s) => (s.do === 'sync' ? [s.n] : []));
        expect(syncs(steps.mine)).toEqual(syncs(steps.theirs));
        for (const step of [...steps.mine, ...steps.theirs]) {
          if (step.do !== 'walk') continue;
          expect(step.x).toBeGreaterThanOrEqual(SPAN[0]);
          expect(step.x).toBeLessThanOrEqual(SPAN[1]);
        }
      }
    }
  });

  it('needs the same ground and room for two', () => {
    expect(sameGround(report(0), report(500))).toBe(true);
    expect(sameGround(report(0), report(500, { support: '7' }))).toBe(false);
    expect(sceneSteps('sit', report(10), report(60), [0, 80])).toBeNull();
  });

  it('greets first, does not repeat itself, claps hands only at the same size', () => {
    expect(chooseScene(report(0), report(1), null)).toBe('greet');
    for (let i = 0; i < 20; i++) {
      expect(chooseScene(report(0), report(1), 'tag', () => i / 20)).not.toBe('tag');
      expect(chooseScene(report(0), report(1, { height: 800 }), 'tag', () => i / 20)).not.toBe('five');
    }
  });

  it.each(KINDS)('plays %s through on both sides', (kind) => {
    const [a, b] = [new Walker(400), new Walker(900)];
    a.tick(0);
    b.tick(0);
    const steps = sceneSteps(kind, report(a.x), report(b.x), SPAN, () => 0.5)!;
    expect(a.behavior.meet(0, steps.mine)).toBe(true);
    expect(b.behavior.meet(0, steps.theirs)).toBe(true);
    let now = 0;
    while (now < 120_000 && !(a.over && b.over)) {
      now += 100;
      a.tick(now);
      b.tick(now);
      if (a.ready >= 0 && b.ready >= a.ready) a.behavior.synced(now, a.ready);
      if (b.ready >= 0 && a.ready >= b.ready) b.behavior.synced(now, b.ready);
    }
    expect(a.over && b.over).toBe(true);
    expect(a.behavior.brokeOff || b.behavior.brokeOff).toBe(false);
    expect(Math.abs(a.x - b.x)).toBeLessThan(440);
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(100);
  });

  it('breaks off when one is picked up', () => {
    const a = new Walker(400);
    a.tick(0);
    a.behavior.meet(0, sceneSteps('tag', report(400), report(900), SPAN)!.mine);
    a.tick(100);
    a.behavior.dragStart(200);
    a.tick(300);
    expect(a.over).toBe(true);
    expect(a.behavior.brokeOff).toBe(true);
  });
});
