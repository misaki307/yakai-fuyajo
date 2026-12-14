// =============================================================
//  生活圏ごとの「海の雰囲気」（2026-12-13）
//  泳いでいて景色がずっと同じにならないように、生活圏（歓楽街・音楽街…）ごとに水の色・光・海底の草の色を変える。
//  どこも「夜の海」のまま（水の明るさはそろえる。暗くしない）で、色あい・澄みぐあい・光の筋の強さだけを変える。
//  いまいる場所の生活圏へ、少しずつ（数秒かけて）移っていく。
//
//  water：遠くの水の色（霧の色）。エリアのネオン色がほんの少し混ざる（water.js の fogColorFor）
//  fog：霧の濃さ（外の基本の濃さ × これ）。小さいほど澄んで遠くまで見える
//  top：上を見たときの水面の色
//  sky：空の明かり [上の色, 下の色, 強さ（外の基本 × これ）]
//  caustic：地面に映る水面の光の網目の色　shaft：水面から差しこむ光の筋の色（明るいほど強い）
//  grass：海底の草 [根もと, 先]
// =============================================================
import * as THREE from 'three';
import { areaById } from '../data/areas.js';

export const MOODS = {
  // 歓楽街：すみれ色がかった水に、桃色の光の網目。華やかな夜
  kanraku: { water: '#3a5e86', fog: 1.0, top: '#9ab8f0', sky: ['#d0b0ec', '#3c2c58', 1.0], caustic: '#ffb4e4', shaft: '#8a6ac8', grass: ['#5a3a5a', '#e08ab8'] },
  // 音楽街：深い藍の水、青い光。少し濁って、低音の響く夜
  ongaku: { water: '#226099', fog: 1.18, top: '#6a96f0', sky: ['#9aa4ff', '#1c2450', 0.95], caustic: '#9cacff', shaft: '#4a5ad8', grass: ['#243a6a', '#6ad0ff'] },
  // 商業街：澄んだターコイズ。光の筋が強く、白い砂の明るい通り
  shogyo: { water: '#168a92', fog: 0.8, top: '#7ae6f4', sky: ['#c4f6fa', '#5aa4ac', 1.12], caustic: '#d0ffff', shaft: '#7ad0e8', grass: ['#3a7a5a', '#b8f0a0'] },
  // 住宅街：みどりがかった静かな水。昆布の森の、おだやかな光
  jutaku: { water: '#24786a', fog: 1.0, top: '#8ae4c4', sky: ['#c4f0cc', '#3a6a50', 1.0], caustic: '#e0ffc4', shaft: '#6ab890', grass: ['#2f6a34', '#9ac25a'] },
  // 大通り：はがね色の青。広い道の、少しひんやりした水
  odori: { water: '#1c6c8a', fog: 0.92, top: '#6ac4ec', sky: ['#a8d4f4', '#30506a', 1.0], caustic: '#b4e8ff', shaft: '#5a8ac8', grass: ['#3a5a4a', '#a0c890'] },
};
// エリアだけ少し変える所（生活圏の色の上に）
const AREA_MOOD = {
  roji: { water: '#3a6676', caustic: '#ffd0a0', shaft: '#b08a5a', grass: ['#4a5a2a', '#d8c060'] }, // 路地裏：赤ちょうちんの琥珀色
  highway: { fog: 1.05, water: '#1e6482' },
};

export function moodOf(areaId) {
  const a = areaById(areaId);
  return { ...(MOODS[a?.zone] || MOODS.odori), ...(AREA_MOOD[areaId] || {}) };
}

// いまの雰囲気（色は THREE.Color）。target へ k（0〜1）だけ近づける
export function makeMood() {
  const m = moodOf('kyaba');
  const C = (c) => new THREE.Color(c);
  return {
    water: C(m.water),
    fog: m.fog,
    top: C(m.top),
    sky0: C(m.sky[0]),
    sky1: C(m.sky[1]),
    light: m.sky[2],
    caustic: C(m.caustic),
    shaft: C(m.shaft),
    grass0: C(m.grass[0]),
    grass1: C(m.grass[1]),
  };
}
const tmp = new THREE.Color();
export function stepMood(cur, areaId, k) {
  const m = moodOf(areaId);
  cur.water.lerp(tmp.set(m.water), k);
  cur.fog += (m.fog - cur.fog) * k;
  cur.top.lerp(tmp.set(m.top), k);
  cur.sky0.lerp(tmp.set(m.sky[0]), k);
  cur.sky1.lerp(tmp.set(m.sky[1]), k);
  cur.light += (m.sky[2] - cur.light) * k;
  cur.caustic.lerp(tmp.set(m.caustic), k);
  cur.shaft.lerp(tmp.set(m.shaft), k);
  cur.grass0.lerp(tmp.set(m.grass[0]), k);
  cur.grass1.lerp(tmp.set(m.grass[1]), k);
  return cur;
}
