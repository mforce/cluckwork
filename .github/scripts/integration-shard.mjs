#!/usr/bin/env node
// Deterministic, class-level sharding for Cluckwork.Api.IntegrationTests (#1653).
// Reads `dotnet test --no-build --list-tests -- xUnit.PreEnumerateTheories=false`
// from stdin, partitions all discovered classes across N shards via greedy LPT
// with optional advisory timing hints, and writes a VSTest `.runsettings` file
// using exact `FullyQualifiedName=` matches.

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LIST_MARKER = "The following Tests are available:";
export const DEFAULT_WEIGHT_PER_METHOD = 0.7;
export const MIN_CLASS_WEIGHT = 1.0;

const VSTEST_FILTER_METACHARS = /[|&~=!()\\]/;
const CONTROL_OR_SPACE = /[\s\x00-\x1f\x7f]/;
const CLASS_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*(?:`\d+)?(?:[.+][A-Za-z_][A-Za-z0-9_]*(?:`\d+)?)*$/;
const METHOD_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function compareCodeUnits(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function validateMethodName(method) {
  if (typeof method !== "string" || method.length === 0) {
    throw new Error("Empty test method name");
  }
  if (CONTROL_OR_SPACE.test(method)) {
    throw new Error(`Invalid whitespace or control character in test method name: ${JSON.stringify(method)}`);
  }
  if (VSTEST_FILTER_METACHARS.test(method)) {
    throw new Error(`Disallowed VSTest filter metacharacter in test method name: ${JSON.stringify(method)}`);
  }
  const dot = method.lastIndexOf(".");
  if (dot <= 0 || dot >= method.length - 1) {
    throw new Error(`Test method name is missing a class prefix: ${JSON.stringify(method)}`);
  }
  const className = method.slice(0, dot);
  const memberName = method.slice(dot + 1);
  if (!CLASS_NAME_PATTERN.test(className) || !METHOD_NAME_PATTERN.test(memberName)) {
    throw new Error(`Malformed test method identifier: ${JSON.stringify(method)}`);
  }
}

export function parseListedMethods(stdout) {
  if (typeof stdout !== "string" || stdout.length === 0) {
    throw new Error("Empty --list-tests output");
  }
  if (/[\u0085\u2028\u2029]/.test(stdout)) {
    throw new Error("Unexpected Unicode line separator in --list-tests output");
  }
  const normalized = stdout.replace(/\r\n/g, "\n");
  if (normalized.includes("\r")) {
    throw new Error("Unexpected bare CR in --list-tests output");
  }
  const lines = normalized.split("\n");
  const markerIndices = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === LIST_MARKER) markerIndices.push(i);
  }
  if (markerIndices.length !== 1) {
    throw new Error(`Expected exactly one '${LIST_MARKER}' header, found ${markerIndices.length}`);
  }

  const seen = new Set();
  const methods = [];
  let sawTrailingBlank = false;
  for (let i = markerIndices[0] + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line === "") {
      sawTrailingBlank = true;
      continue;
    }
    if (sawTrailingBlank) {
      throw new Error(`Unexpected content after trailing blank line: ${JSON.stringify(line)}`);
    }
    if (!/^    \S/.test(line)) {
      throw new Error(`Unexpected non-test line after '${LIST_MARKER}': ${JSON.stringify(line)}`);
    }
    const method = line.slice(4);
    validateMethodName(method);
    if (!seen.has(method)) {
      seen.add(method);
      methods.push(method);
    }
  }

  if (methods.length === 0) {
    throw new Error(`No test methods found after '${LIST_MARKER}'`);
  }
  return methods.sort(compareCodeUnits);
}

export function groupMethodsByClass(methods) {
  if (!Array.isArray(methods) || methods.length === 0) {
    throw new Error("Cannot group an empty method list");
  }
  const map = new Map();
  for (const method of methods) {
    validateMethodName(method);
    const dot = method.lastIndexOf(".");
    const className = method.slice(0, dot);
    let list = map.get(className);
    if (!list) {
      list = [];
      map.set(className, list);
    }
    if (!list.includes(method)) list.push(method);
  }
  const sorted = new Map();
  for (const className of [...map.keys()].sort(compareCodeUnits)) {
    sorted.set(className, map.get(className).sort(compareCodeUnits));
  }
  return sorted;
}

export function loadAdvisoryWeights(weightsPath) {
  const raw = JSON.parse(readFileSync(weightsPath, "utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Weights file must be a JSON object: ${weightsPath}`);
  }
  const validated = {};
  for (const [className, value] of Object.entries(raw)) {
    if (!CLASS_NAME_PATTERN.test(className)) {
      throw new Error(`Invalid class name in weights file: ${JSON.stringify(className)}`);
    }
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new Error(`Invalid weight for ${className}: ${JSON.stringify(value)}`);
    }
    validated[className] = value;
  }
  return validated;
}

export function partitionClasses(classMethods, totalShards, weights = {}) {
  if (!Number.isInteger(totalShards) || totalShards < 1) {
    throw new Error(`totalShards must be a positive integer, got ${totalShards}`);
  }
  if (!(classMethods instanceof Map) || classMethods.size < totalShards) {
    throw new Error(`Expected at least ${totalShards} test classes, found ${classMethods instanceof Map ? classMethods.size : 0}`);
  }

  const entries = [];
  for (const [className, methods] of classMethods.entries()) {
    if (!Array.isArray(methods) || methods.length === 0) {
      throw new Error(`Test class has no methods: ${className}`);
    }
    let weight;
    if (Object.hasOwn(weights, className)) {
      weight = weights[className];
      if (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0) {
        throw new Error(`Invalid weight for ${className}: ${JSON.stringify(weight)}`);
      }
    } else {
      weight = Math.max(MIN_CLASS_WEIGHT, methods.length * DEFAULT_WEIGHT_PER_METHOD);
    }
    entries.push({ className, methods, weight });
  }

  entries.sort((a, b) => (b.weight !== a.weight ? b.weight - a.weight : compareCodeUnits(a.className, b.className)));

  const shards = Array.from({ length: totalShards }, (_, i) => ({
    shard: i + 1,
    classes: [],
    methods: [],
    estimatedWeight: 0,
  }));

  for (const entry of entries) {
    let target = shards[0];
    for (let i = 1; i < shards.length; i++) {
      if (shards[i].estimatedWeight < target.estimatedWeight) {
        target = shards[i];
      }
    }
    target.classes.push(entry.className);
    target.methods.push(...entry.methods);
    target.estimatedWeight += entry.weight;
  }

  const seenClasses = new Set();
  const seenMethods = new Set();
  for (const shard of shards) {
    if (shard.classes.length === 0 || shard.methods.length === 0) {
      throw new Error(`Shard ${shard.shard}/${totalShards} received 0 tests`);
    }
    shard.classes.sort(compareCodeUnits);
    shard.methods.sort(compareCodeUnits);
    shard.estimatedWeight = Math.round(shard.estimatedWeight * 10) / 10;
    for (const c of shard.classes) {
      if (seenClasses.has(c)) throw new Error(`Duplicate class across shards: ${c}`);
      seenClasses.add(c);
    }
    for (const m of shard.methods) {
      if (seenMethods.has(m)) throw new Error(`Duplicate method across shards: ${m}`);
      seenMethods.add(m);
    }
  }
  if (seenClasses.size !== classMethods.size) {
    throw new Error(`Partition lost classes: assigned ${seenClasses.size} of ${classMethods.size}`);
  }
  return shards;
}

export function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildRunSettingsXml(methods) {
  if (!Array.isArray(methods) || methods.length === 0) {
    throw new Error("Cannot build .runsettings for an empty method list");
  }
  for (const method of methods) {
    validateMethodName(method);
  }
  const filter = methods.map((m) => `FullyQualifiedName=${m}`).join("|");
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<RunSettings>",
    "  <RunConfiguration>",
    `    <TestCaseFilter>${escapeXml(filter)}</TestCaseFilter>`,
    "  </RunConfiguration>",
    "</RunSettings>",
    "",
  ].join("\n");
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--shard" || flag === "--total" || flag === "--out" || flag === "--weights") {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
      args[flag.slice(2)] = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${flag}`);
    }
  }
  const total = Number(args.total);
  const shard = Number(args.shard);
  if (!Number.isInteger(total) || total < 1) throw new Error(`--total must be a positive integer, got ${args.total}`);
  if (!Number.isInteger(shard) || shard < 1 || shard > total) {
    throw new Error(`--shard must be an integer in 1..${total}, got ${args.shard}`);
  }
  if (!args.out) throw new Error("--out is required");
  return { shard, total, out: args.out, weightsPath: args.weights };
}

function main() {
  const { shard, total, out, weightsPath } = parseCliArgs(process.argv.slice(2));
  const stdin = readFileSync(0, "utf8");
  const methods = parseListedMethods(stdin);
  const classMethods = groupMethodsByClass(methods);
  const weights = weightsPath ? loadAdvisoryWeights(weightsPath) : {};
  const shards = partitionClasses(classMethods, total, weights);
  const selected = shards[shard - 1];
  const xml = buildRunSettingsXml(selected.methods);
  writeFileSync(out, xml, "utf8");
  process.stdout.write(
    `Shard ${selected.shard}/${total}: ${selected.classes.length}/${classMethods.size} classes, ${selected.methods.length}/${methods.length} methods, est_weight=${selected.estimatedWeight}\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`integration-shard: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
