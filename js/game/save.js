// =============================================================
//  図鑑・親密度・観察ノートの保存（このブラウザの中だけ）
//  展示モード（?kiosk=1）では保存せず、次の人のためにリセットされる
// =============================================================
import { CREATURES } from '../data/creatures.js';
const KEY = 'yakai.save.v1';

const empty = () => ({ discovered: {}, affinity: {}, notes: {}, visits: 0, residents: {}, titles: [] });

export class SaveData {
  constructor({ persist = true } = {}) {
    this.persist = persist;
    this.data = empty();
    if (persist) {
      try {
        // 前の名前で保存した記録があれば、いまの名前へ移す（古い名前は消す）
        if (localStorage.getItem(KEY) == null) {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k !== KEY && k.endsWith('.save.v1')) {
              localStorage.setItem(KEY, localStorage.getItem(k));
              localStorage.removeItem(k);
              break;
            }
          }
        }
        const raw = localStorage.getItem(KEY);
        if (raw) this.data = { ...empty(), ...JSON.parse(raw) };
      } catch (e) {
        /* 読めなくても動く */
      }
    }
    this.data.visits++;
    this.save();
  }

  save() {
    if (!this.persist) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) {
      /* 保存できなくても動く */
    }
  }

  reset() {
    this.data = empty();
    this.save();
  }

  isDiscovered(id) {
    return !!this.data.discovered[id];
  }

  discover(id) {
    if (this.data.discovered[id]) return false;
    this.data.discovered[id] = Date.now();
    this.save();
    return true;
  }

  // いま図鑑にいる生き物だけ数える（消した生き物の古い記録は数えない）
  get discoveredCount() {
    return CREATURES.filter((c) => this.data.discovered[c.id]).length;
  }

  getAffinity(id) {
    return this.data.affinity[id] || 0;
  }

  setAffinity(id, v) {
    this.data.affinity[id] = Math.round(v * 100) / 100;
    this.save();
  }

  // ---------- 街の住人（個体）：出会った記録と、なかよし度（0〜5） ----------
  isMet(id) {
    return !!this.data.residents[id];
  }

  meet(id) {
    if (this.data.residents[id]) return false;
    this.data.residents[id] = { t: Date.now(), aff: 0 };
    this.save();
    return true;
  }

  get metCount() {
    return Object.keys(this.data.residents).length;
  }

  getResAff(id) {
    return this.data.residents[id]?.aff || 0;
  }

  setResAff(id, v) {
    if (!this.data.residents[id]) this.data.residents[id] = { t: Date.now(), aff: 0 };
    this.data.residents[id].aff = Math.max(0, Math.min(5, v));
    this.save();
  }

  hasTitle(label) {
    return this.data.titles.includes(label);
  }

  addTitle(label) {
    if (this.data.titles.includes(label)) return false;
    this.data.titles.push(label);
    this.save();
    return true;
  }

  hasNote(id, key) {
    return (this.data.notes[id] || []).includes(key);
  }

  addNote(id, key) {
    const list = (this.data.notes[id] = this.data.notes[id] || []);
    if (list.includes(key)) return false;
    list.push(key);
    this.save();
    return true;
  }
}
