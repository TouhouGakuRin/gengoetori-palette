/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 备份格式：只认 mlab- 前缀、带 format/version，坏文件一律拒绝
// 跑法：node tests/backup.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const js = readFileSync(join(here, "..", "src", "js", "52-ui-backup.js"), "utf8");

const prelude = `
const localStorage = { _d: {},
  get length(){ return Object.keys(this._d).length; },
  key(i){ const k = Object.keys(this._d)[i]; return k === undefined ? null : k; },
  getItem(k){ return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v){ this._d[k] = String(v); },
  removeItem(k){ delete this._d[k]; } };
const window = {};
const document = { querySelector(){ return null; } };
`;
const api = new Function(prelude + js + `
return { backupPayload, parseBackup, applyBackup, backupEntries, storageChars,
         clearBackupData, backupFileName, BACKUP_FORMAT, BACKUP_VERSION, ls: localStorage };`)();

const ls = api.ls;
function fresh(){ api.clearBackupData(); ls.removeItem("other-site"); }

test("导出快照只带 mlab- 前缀", () => {
  fresh();
  ls.setItem("mlab-tone", "5");
  ls.setItem("mlab-deck", "[]");
  ls.setItem("other-site", "x");
  const p = api.backupPayload("1.1.1");
  assert.equal(p.format, api.BACKUP_FORMAT);
  assert.equal(p.version, api.BACKUP_VERSION);
  assert.equal(p.appVersion, "1.1.1");
  assert.deepEqual(Object.keys(p.entries).sort(), ["mlab-deck", "mlab-tone"]);
});

test("导出再导入，条目原样回来", () => {
  fresh();
  ls.setItem("mlab-a4", "442");
  const p = api.backupPayload("1.1.1");
  api.clearBackupData();
  assert.equal(api.storageChars(), 0);
  const back = api.parseBackup(JSON.stringify(p));
  assert.equal(back.ok, true);
  assert.equal(back.count, 1);
  api.applyBackup(back.entries);
  assert.equal(ls.getItem("mlab-a4"), "442");
});

test("拒绝不是本程序的 JSON", () => {
  assert.equal(api.parseBackup("{}").ok, false);
  assert.equal(api.parseBackup("not json").ok, false);
  assert.equal(api.parseBackup(JSON.stringify({ format: "x" })).ok, false);
});

test("拒绝未来版本", () => {
  const r = api.parseBackup(JSON.stringify({
    format: api.BACKUP_FORMAT, version: 99, entries: {} }));
  assert.equal(r.ok, false);
  assert.match(r.reason, /更新/);
});

test("非 mlab- 键与非法值被丢弃", () => {
  const r = api.parseBackup(JSON.stringify({
    format: api.BACKUP_FORMAT, version: 1,
    entries: { "mlab-tone": "3", "evil": "x", "mlab-bad key": "y", "mlab-num": 5 } }));
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.entries), ["mlab-tone"]);
});

test("恢复出厂只清 mlab-，不动其他数据", () => {
  fresh();
  ls.setItem("mlab-theme", "light");
  ls.setItem("other-site", "keep");
  const n = api.clearBackupData();
  assert.equal(n, 1);
  assert.equal(ls.getItem("other-site"), "keep");
  assert.equal(ls.getItem("mlab-theme"), null);
});

test("备份文件名带版本与时间", () => {
  assert.match(api.backupFileName("1.1.1"), /^幻歌鸟调色盘-备份-1\.1\.1-\d{8}-\d{4}\.json$/);
});

test("拒绝空条目备份（count === 0）", () => {
  const r1 = api.parseBackup(JSON.stringify({ format: api.BACKUP_FORMAT, version: 1, entries: {} }));
  assert.equal(r1.ok, false);
  const r2 = api.parseBackup(JSON.stringify({ format: api.BACKUP_FORMAT, version: 1, entries: { "other": "1" } }));
  assert.equal(r2.ok, false);
});

test("导入前校验 file.size、先 suspendSessionSave 与 clearBackupData 再覆盖，重置也先 suspendSessionSave", () => {
  let suspended = 0, readCalled = 0, toasted = "";
  const storeStub = { suspendSessionSave(){ suspended++; } };
  const FileReaderStub = function(){
    this.readAsText = (file) => {
      readCalled++;
      this.result = file._text;
      if(this.onload) this.onload();
    };
  };
  const env = new Function(
    "store", "confirm", "toast", "FileReader", "location", "setTimeout",
    prelude + js + "\nreturn { importBackupFile, resetAllData, ls: localStorage, BACKUP_FORMAT, BACKUP_MAX_BYTES };"
  )(
    storeStub,
    () => true,
    m => { toasted = m; },
    FileReaderStub,
    { reload(){} },
    () => 0
  );

  // 1) 超大文件在 readAsText 之前即被拒绝
  env.importBackupFile({ size: env.BACKUP_MAX_BYTES * 2 + 1, _text: "{}" });
  assert.equal(readCalled, 0, "超限文件不应进入 FileReader");
  assert.match(toasted, /超限/);

  // 2) 导入前清空旧 mlab-* 键并暂停会话落盘
  env.ls.setItem("mlab-old", "stale");
  env.ls.setItem("mlab-tone", "9");
  const payload = JSON.stringify({ format: env.BACKUP_FORMAT, version: 1, entries: { "mlab-tone": "2" } });
  env.importBackupFile({ size: payload.length, _text: payload });
  assert.equal(suspended, 1);
  assert.equal(env.ls.getItem("mlab-old"), null, "旧键必须被清除");
  assert.equal(env.ls.getItem("mlab-tone"), "2");

  // 3) 恢复出厂前同样调用 suspendSessionSave
  env.resetAllData();
  assert.equal(suspended, 2);
  assert.equal(env.ls.getItem("mlab-tone"), null);
});

test("v2.0 全部新增 mlab-* 键导出、清洗与安全恢复往返", () => {
  fresh();
  const v2Keys = {
    "mlab-inst": "guitar",
    "mlab-reverb": "0.35",
    "mlab-attack": "28",
    "mlab-release": "480",
    "mlab-volume": "125",
    "mlab-muted": "0",
    "mlab-stage-pinned": "1",
    "mlab-stage-staff-mode": "trail",
    "mlab-stage-staff-keysig": "0",
    "mlab-acc-pref": "sharp",
    "mlab-timbre": "analog",
    "mlab-lib-col": "1",
    "mlab-stage-span": "88",
    "mlab-stage-guide": "1",
    "mlab-stage-keys": "0",
    "mlab-quiz-fixed": "1",
    "mlab-quiz-stats": JSON.stringify({ correct: 12, total: 15, streak: 4, bestStreak: 7 }),
    "mlab-bpm": "118",
  };
  for(const [k, v] of Object.entries(v2Keys)) ls.setItem(k, v);

  const payload = api.backupPayload("2.0.0");
  assert.deepEqual(Object.keys(payload.entries).sort(), Object.keys(v2Keys).sort());

  api.clearBackupData();
  assert.equal(api.storageChars(), 0);

  const parsed = api.parseBackup(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.count, Object.keys(v2Keys).length);
  api.applyBackup(parsed.entries);

  for(const [k, v] of Object.entries(v2Keys)){
    assert.equal(ls.getItem(k), v, `${k} 应原样恢复`);
  }

  // 畸形/注入 mlab-quiz-stats 与越界 mlab-attack/mlab-release/mlab-volume/mlab-muted/mlab-stage-pinned/mlab-timbre 应被安全清洗
  const dirty = JSON.stringify({
    format: api.BACKUP_FORMAT,
    version: 1,
    entries: {
      "mlab-quiz-stats": JSON.stringify({ correct: 99, total: 10, streak: -3, bestStreak: 2, xss: "<img src=x>" }),
      "mlab-attack": "999",
      "mlab-release": "bad-num",
      "mlab-volume": "260",
      "mlab-muted": "true",
      "mlab-stage-pinned": "false",
      "mlab-stage-staff-mode": "invalid-mode",
      "mlab-stage-staff-keysig": "not-bool",
      "mlab-acc-pref": "natural",
      "mlab-timbre": "not-a-timbre",
    },
  });
  const cleaned = api.parseBackup(dirty);
  assert.equal(cleaned.ok, true);
  assert.deepEqual(JSON.parse(cleaned.entries["mlab-quiz-stats"]), {
    correct: 10, total: 10, streak: 0, bestStreak: 2,
  });
  assert.equal(cleaned.entries["mlab-attack"], "250");
  assert.equal(cleaned.entries["mlab-release"], "320");
  assert.equal(cleaned.entries["mlab-volume"], "150");
  assert.equal(cleaned.entries["mlab-muted"], "1");
  assert.equal(cleaned.entries["mlab-stage-pinned"], "0");
  assert.equal(cleaned.entries["mlab-stage-staff-mode"], "live");
  assert.equal(cleaned.entries["mlab-stage-staff-keysig"], "1");
  assert.equal(cleaned.entries["mlab-acc-pref"], "flat");
  assert.equal(cleaned.entries["mlab-timbre"], "grand");

  // 全部 10 档主音色均应通过 mlab-timbre 白名单校验
  for(const tb of ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine"]){
    const r = api.parseBackup(JSON.stringify({
      format: api.BACKUP_FORMAT,
      version: 1,
      entries: { "mlab-timbre": tb },
    }));
    assert.equal(r.ok, true);
    assert.equal(r.entries["mlab-timbre"], tb, `音色 ${tb} 应在备份白名单中`);
  }
});

test("v2.2 新增 6 个 mlab-* 键备份导出、合法性校验与非法值回退默认", () => {
  fresh();
  const v22Keys = {
    "mlab-chord-show-symbol": "0",
    "mlab-chord-show-func": "1",
    "mlab-func-key-mode": "minor",
    "mlab-func-notation": "roman",
    "mlab-trail-min-notes": "3",
    "mlab-dock-hidden": "1",
  };
  for(const [k, v] of Object.entries(v22Keys)) ls.setItem(k, v);

  const payload = api.backupPayload("2.2.0");
  assert.deepEqual(Object.keys(payload.entries).sort(), Object.keys(v22Keys).sort());

  api.clearBackupData();
  const parsed = api.parseBackup(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.count, 6);
  api.applyBackup(parsed.entries);
  for(const [k, v] of Object.entries(v22Keys)){
    assert.equal(ls.getItem(k), v, `${k} 应原样恢复`);
  }

  // 双 "0" 备份自动兜底：mlab-chord-show-symbol 与 mlab-chord-show-func 同为 "0"/"false" 时强置 symbol="1"
  const bothZero = api.parseBackup(JSON.stringify({
    format: api.BACKUP_FORMAT,
    version: 1,
    entries: {
      "mlab-chord-show-symbol": "0",
      "mlab-chord-show-func": "0",
    },
  }));
  assert.equal(bothZero.ok, true);
  assert.equal(bothZero.entries["mlab-chord-show-symbol"], "1");
  assert.equal(bothZero.entries["mlab-chord-show-func"], "0");

  const bothFalse = api.parseBackup(JSON.stringify({
    format: api.BACKUP_FORMAT,
    version: 1,
    entries: {
      "mlab-chord-show-symbol": "false",
      "mlab-chord-show-func": "false",
    },
  }));
  assert.equal(bothFalse.ok, true);
  assert.equal(bothFalse.entries["mlab-chord-show-symbol"], "1");
  assert.equal(bothFalse.entries["mlab-chord-show-func"], "0");

  // "true"/"false" 字符串标准化
  const boolStrs = api.parseBackup(JSON.stringify({
    format: api.BACKUP_FORMAT,
    version: 1,
    entries: {
      "mlab-chord-show-symbol": "true",
      "mlab-chord-show-func": "false",
      "mlab-dock-hidden": "true",
      "mlab-func-key-mode": "major",
      "mlab-func-notation": "tsd",
      "mlab-trail-min-notes": "1",
    },
  }));
  assert.equal(boolStrs.ok, true);
  assert.equal(boolStrs.entries["mlab-chord-show-symbol"], "1");
  assert.equal(boolStrs.entries["mlab-chord-show-func"], "0");
  assert.equal(boolStrs.entries["mlab-dock-hidden"], "1");
  assert.equal(boolStrs.entries["mlab-func-key-mode"], "major");
  assert.equal(boolStrs.entries["mlab-func-notation"], "tsd");
  assert.equal(boolStrs.entries["mlab-trail-min-notes"], "1");

  // 非法值回退默认
  const dirty = api.parseBackup(JSON.stringify({
    format: api.BACKUP_FORMAT,
    version: 1,
    entries: {
      "mlab-chord-show-symbol": "not-bool",
      "mlab-chord-show-func": "maybe",
      "mlab-func-key-mode": "dorian",
      "mlab-func-notation": "abc",
      "mlab-trail-min-notes": "2",
      "mlab-dock-hidden": "bad",
    },
  }));
  assert.equal(dirty.ok, true);
  assert.equal(dirty.entries["mlab-chord-show-symbol"], "1");
  assert.equal(dirty.entries["mlab-chord-show-func"], "1");
  assert.equal(dirty.entries["mlab-func-key-mode"], "major");
  assert.equal(dirty.entries["mlab-func-notation"], "tsd");
  assert.equal(dirty.entries["mlab-trail-min-notes"], "1");
  assert.equal(dirty.entries["mlab-dock-hidden"], "0");

  // 非字符串类型值仍按严格模式丢弃
  const wrongTypes = api.parseBackup(JSON.stringify({
    format: api.BACKUP_FORMAT,
    version: 1,
    entries: {
      "mlab-func-key-mode": "minor",
      "mlab-trail-min-notes": 3,
      "mlab-dock-hidden": true,
    },
  }));
  assert.equal(wrongTypes.ok, true);
  assert.deepEqual(Object.keys(wrongTypes.entries), ["mlab-func-key-mode"]);
});
