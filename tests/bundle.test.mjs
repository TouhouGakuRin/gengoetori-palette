/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 全量打包完整性防线：合并语法校验 + 跨文件顶层重名检测 + 全仓零 emoji/装饰符检查
// 跑法：node tests/bundle.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = join(here, "..");
const jsDir = join(rootDir, "src", "js");
const shellPath = join(rootDir, "src", "shell.html");

const jsFiles = readdirSync(jsDir).filter(f => f.endsWith(".js")).sort();
const sources = jsFiles.map(f => ({ name: f, code: readFileSync(join(jsDir, f), "utf8") }));
const bundled = sources.map(s => `/* === ${s.name} === */\n${s.code}`).join("\n");

test("bundle：按字典序拼接全部 src/js/*.js 通过 vm.Script 语法校验（零重复 const/let/class）", () => {
  assert.ok(jsFiles.length >= 30, "src/js 模块数量异常: " + jsFiles.length);
  assert.doesNotThrow(() => {
    new vm.Script(bundled, { filename: "bundled-app.js" });
  }, "合并脚本存在语法错误或重复顶层声明");
});

test("bundle：扫描各模块顶层 function/const/let/class 声明，无跨文件重名覆盖", () => {
  // 匹配行首顶层声明（排除注释与缩进块内局部声明）
  const declRe = /^(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|(?:const|let|class)\s+([A-Za-z_$][\w$]*))/gm;
  const owners = new Map();
  const dups = [];

  for(const { name, code } of sources){
    // 剔除多行注释与单行注释，保留换行结构
    const cleaned = code
      .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "))
      .replace(/\/\/[^\n]*/g, "");
    let m;
    while((m = declRe.exec(cleaned)) !== null){
      const id = m[1] || m[2];
      if(!id) continue;
      if(owners.has(id) && owners.get(id) !== name){
        dups.push(`${id} (${owners.get(id)} vs ${name})`);
      } else {
        owners.set(id, name);
      }
    }
  }

  assert.deepEqual(dups, [], "发现跨文件顶层重名声明：\n" + dups.join("\n"));
});

test("bundle：全仓 src/shell.html 与全部 src/js/*.js 严格零 emoji 与零禁止装饰符号", () => {
  const bannedRe = /[\u{1F300}-\u{1FAFF}\u25B6\u25A0\u25BE\u2726\u26A0]/gu;
  const violations = [];

  const checkFile = (label, text) => {
    const lines = text.split(/\r?\n/);
    for(let i = 0; i < lines.length; i++){
      const hits = lines[i].match(bannedRe);
      if(hits){
        violations.push(`${label}:${i + 1} -> ${hits.join(" ")}`);
      }
    }
  };

  checkFile("src/shell.html", readFileSync(shellPath, "utf8"));
  for(const { name, code } of sources){
    checkFile("src/js/" + name, code);
  }

  assert.deepEqual(violations, [], "发现禁止的 emoji 或装饰符号：\n" + violations.join("\n"));
});
