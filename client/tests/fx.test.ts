// 动效数学（core/fx）：缓动、弹簧、错峰、反馈分级（UI 动效那一半；粒子、震屏、弧线飞、数字滚动是果园的 ui/fx.ts 主线，不在这里）。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as E from '../assets/scripts/core/fx/easing';
import { comboSpec, feedbackSpec, SEMITONE } from '../assets/scripts/core/fx/feedback';
import { fallDuration, staggerDelay, waveDelay } from '../assets/scripts/core/fx/path';
import { dampingFor, dampingRatio, pivotOffset, Spring, squash } from '../assets/scripts/core/fx/spring';

const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) <= eps;

describe('缓动', () => {
  const all: [string, E.Ease][] = [
    ['linear', E.linear],
    ['inQuad', E.inQuad],
    ['outQuad', E.outQuad],
    ['inOutQuad', E.inOutQuad],
    ['inCubic', E.inCubic],
    ['outCubic', E.outCubic],
    ['inOutCubic', E.inOutCubic],
    ['outQuart', E.outQuart],
    ['outQuint', E.outQuint],
    ['outExpo', E.outExpo],
    ['inOutSine', E.inOutSine],
    ['outBack', E.outBack(1.7)],
    ['inBack', E.inBack(1.7)],
    ['outElastic', E.outElastic],
    ['outBounce', E.outBounce],
  ];
  it('全部从 0 开始、停在 1', () => {
    for (const [name, f] of all) {
      assert.ok(near(f(0), 0, 1e-3), `${name}(0)`);
      assert.ok(near(f(1), 1, 1e-3), `${name}(1)`);
    }
  });
  it('outBack 中途冲过头（s 越大冲得越多），inBack 先往回拉', () => {
    const peak = (s: number): number => Math.max(...Array.from({ length: 101 }, (_, i) => E.outBack(s)(i / 100)));
    assert.ok(peak(1.7) > 1.05 && peak(1.7) < 1.15);
    assert.ok(peak(3) > peak(1.7));
    assert.ok(E.inBack(1.7)(0.2) < 0);
  });
  it('出现用 out（前快），消失用 in（后快）', () => {
    assert.ok(E.outCubic(0.3) > 0.5);
    assert.ok(E.inQuad(0.3) < 0.1);
  });
  it('window01、approach', () => {
    assert.equal(E.window01(0.5, 1, 1), 0);
    assert.equal(E.window01(1.5, 1, 1), 0.5);
    assert.equal(E.window01(3, 1, 1), 1);
    assert.ok(near(E.approach(0, 10, 5, 100), 10));
  });
});

describe('弹簧、压扁拉长', () => {
  it('按钮手感 (600, 28) 不发散，半秒内停稳在目标', () => {
    const s = new Spring(0, { stiffness: 600, damping: 28 });
    s.target = 1;
    for (let i = 0; i < 30; i++) s.update(1 / 60);
    assert.ok(s.settled || Math.abs(s.value - 1) < 0.01);
  });
  it('果冻落地 (400, 13) 会晃（过冲），掉帧（一帧 0.5 秒）也不会炸', () => {
    const s = new Spring(0, { stiffness: 400, damping: 13 });
    s.target = 1;
    let max = 0;
    for (let i = 0; i < 120; i++) {
      s.update(1 / 60);
      max = Math.max(max, s.value);
    }
    assert.ok(max > 1.05, '有过冲');
    const t = new Spring(0, { stiffness: 400, damping: 13 });
    t.target = 1;
    t.update(0.5);
    assert.ok(Number.isFinite(t.value) && Math.abs(t.value) < 3);
  });
  it('阻尼比换算来回一致', () => {
    assert.ok(near(dampingRatio(400, dampingFor(400, 0.7)), 0.7));
  });
  it('压扁保体积：sx × sy = 1；以底边为轴时底边不动', () => {
    for (const q of [-0.3, -0.1, 0, 0.1, 0.25]) {
      const { sx, sy } = squash(q);
      assert.ok(near(sx * sy, 1, 1e-9), `q=${q}`);
    }
    assert.ok(pivotOffset(100, 0.8) < 0, '压扁时中心往下挪');
    assert.equal(pivotOffset(100, 1), 0);
  });
});

describe('错峰', () => {
  it('错峰、波浪按距离、下落越远越久但有下限', () => {
    assert.ok(near(staggerDelay(3, 0.05, 0.1), 0.25));
    assert.ok(waveDelay({ x: 3, y: 0 }, { x: 0, y: 0 }, 0.03) > waveDelay({ x: 1, y: 0 }, { x: 0, y: 0 }, 0.03));
    assert.equal(fallDuration(0, 0.07, 0.16), 0.16);
    assert.ok(fallDuration(8, 0.07, 0.16) > fallDuration(2, 0.07, 0.16));
  });
});

describe('反馈分级', () => {
  it('越大的事越重：成功按大小加码，失败、过关比点击重', () => {
    const small = feedbackSpec('success', 0);
    const big = feedbackSpec('success', 1);
    assert.ok(big.trauma >= small.trauma && big.particles >= small.particles);
    assert.ok(feedbackSpec('fail').trauma > feedbackSpec('tap').trauma);
    assert.ok(feedbackSpec('win').haptic >= feedbackSpec('tap').haptic);
    assert.equal(feedbackSpec('tap').trauma, 0, '点一下不震屏');
    assert.equal(feedbackSpec('reject').trauma, 0, '点不了不震屏');
  });
  it('连击每一下升半音，到上限不再升', () => {
    assert.ok(near(comboSpec(2).pitch / comboSpec(1).pitch, SEMITONE, 1e-9));
    assert.equal(comboSpec(30).pitch, comboSpec(40).pitch);
  });
});
