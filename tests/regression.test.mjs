import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

import {
  MAX_DIFFS,
  MAX_INLINE_WORD_DIFF_CHARS,
  MAX_INLINE_WORD_DIFF_ROWS,
  MAX_INLINE_WORD_DIFF_WORK,
  MAX_WORD_DIFF_DISTANCE,
  buildInlineDiffMap,
  diffLines,
  diffWords,
} from "../tools/text-diff/diff-core.js";
import { COVERAGE_YEARS } from "../tools/date-calc/cn-holidays.js";

test("diffWords 保留普通修改行的词级标记", () => {
  const pair = diffWords("const price = 100;", "const price = 120;", { inlineHighlight: true });
  assert.ok(pair);
  assert.deepEqual(pair.left.filter((segment) => segment.changed).map((segment) => segment.text), ["100"]);
  assert.deepEqual(pair.right.filter((segment) => segment.changed).map((segment) => segment.text), ["120"]);
});

test("行内差异的对抗输入受共享成本预算约束", { timeout: 5000 }, () => {
  const wordLeft = "a ".repeat(1000);
  const wordRight = "b ".repeat(1000);
  const started = performance.now();
  assert.equal(diffWords(wordLeft, wordRight, { inlineHighlight: true }), null);
  assert.ok(performance.now() - started < 1000, "单行最坏情况不应再跑满旧距离上限");

  const left = Array.from({ length: 600 }, () => wordLeft).join("\n");
  const right = Array.from({ length: 600 }, () => wordRight).join("\n");
  const result = diffLines(left, right, { inlineHighlight: true });
  assert.equal(result.degraded, false);
  assert.equal(result.stats.modify, 600);

  const begin = performance.now();
  const built = buildInlineDiffMap(result.rows, left.split("\n"), right.split("\n"), { inlineHighlight: true });
  const elapsed = performance.now() - begin;
  assert.equal(built.budget.exhausted, true);
  assert.ok(built.budget.usedRows < 600);
  assert.ok(built.budget.remainingWork >= 0);
  assert.ok(built.map.size < 600);
  assert.ok(elapsed < 1500, `共享预算应封顶耗时，实测 ${elapsed.toFixed(1)}ms`);
});

test("共享预算不会误伤普通规模的行内细化", () => {
  const leftLines = Array.from({ length: 600 }, (_, i) => `const value_${i} = old_${i};`);
  const rightLines = Array.from({ length: 600 }, (_, i) => `const value_${i} = new_${i};`);
  const result = diffLines(leftLines.join("\n"), rightLines.join("\n"), { inlineHighlight: true });
  assert.equal(result.degraded, false);
  const built = buildInlineDiffMap(result.rows, leftLines, rightLines, { inlineHighlight: true });
  assert.equal(built.map.size, 600);
  assert.equal(built.budget.exhausted, false);
  assert.ok(built.budget.remainingWork > 0);
});

test("设计文档附录常量与实际代码一致", () => {
  const docs = readFileSync(new URL("../docs/DESIGN.md", import.meta.url), "utf8");
  for (const [name, value] of Object.entries({
    MAX_DIFFS,
    MAX_WORD_DIFF_DISTANCE,
    MAX_INLINE_WORD_DIFF_ROWS,
    MAX_INLINE_WORD_DIFF_CHARS,
    MAX_INLINE_WORD_DIFF_WORK,
  })) {
    assert.match(docs, new RegExp("`" + name + "` \\| " + value + "（"), `${name} 与文档漂移`);
  }
  assert.deepEqual(COVERAGE_YEARS, [2024, 2025, 2026, 2027]);
  assert.ok(docs.includes("`COVERAGE_YEARS` | `[2024, 2025, 2026, 2027]`"));
});
