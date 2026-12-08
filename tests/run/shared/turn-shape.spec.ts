// turn-shape 直测：回合形状谓词的唯一正本（run-state 与 rebuild-guard 共用）。
//
// 为什么要直测而不是只经 run-state / rebuild-guard 间接覆盖：这是"同一判据一个家"的拆分点——
// 它一旦漂移，run 观测面（watch-run / hitl-answer）与 run-driver 的在飞守卫会同时失真，
// 而两边的集成测试各自只覆盖自己那一半。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnOpenOf } from '../../../checks/lib/shared/turn-shape.mjs';

test('turnOpenOf：无回合事件 false / 仅 start true / start 多于 end true / 等量或 end 更多 false', () => {
  assert.equal(turnOpenOf([]), false, '空日志没有开回合');
  assert.equal(turnOpenOf([{ type: 'turn/start' }]), true, 'turn/end 未落 = 回合还开着');
  assert.equal(turnOpenOf([{ type: 'turn/start' }, { type: 'tool/call' }, { type: 'turn/start' }]), true, '多轮：2 start 0 end');
  assert.equal(turnOpenOf([{ type: 'turn/start' }, { type: 'turn/end' }]), false, '一开一合 = 已收口');
  assert.equal(turnOpenOf([{ type: 'turn/end' }]), false, 'end 多于 start 仍算收口（不反向判开）');
});

test('turnOpenOf：只认事件形状——metadata 与嵌套文本里的同名字符串不计', () => {
  assert.equal(turnOpenOf([{ type: 'session/title', data: { title: 'turn/start' } }]), false);
  assert.equal(turnOpenOf([{ type: 'message', data: { type: 'turn/start' } }]), false);
});
