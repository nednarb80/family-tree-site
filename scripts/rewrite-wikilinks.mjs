#!/usr/bin/env node
import { readdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const root = process.cwd()
const contentDir = path.join(root, "content")

const nodeKinds = [
  { dir: "people", nested: true },
  { dir: "families", nested: true },
  { dir: "places", nested: false },
  { dir: "sources", nested: false },
]

async function exists(p) {
  try {
    await readdir(p)
    return true
  } catch {
    return false
  }
}

async function walk(dir) {
  const out = []
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walk(full)))
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      out.push(full)
    }
  }
  return out
}

async function buildSlugMap() {
  const map = new Map()
  for (const kind of nodeKinds) {
    const dir = path.join(contentDir, kind.dir)
    if (!(await exists(dir))) continue

    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (kind.nested && entry.isDirectory()) {
        const slug = entry.name
        map.set(slug, `${kind.dir}/${slug}/${slug}`)
      } else if (!kind.nested && entry.isFile() && entry.name.endsWith(".md")) {
        const slug = entry.name.slice(0, -".md".length)
        map.set(slug, `${kind.dir}/${slug}`)
      }
    }
  }
  return map
}

function rewriteMarkdown(text, slugMap) {
  return text.replace(/!?\[\[([^\]\n]+)\]\]/g, (match, inner) => {
    if (match.startsWith("!")) return match

    const [rawTarget, ...aliasParts] = inner.split("|")
    const alias = aliasParts.length > 0 ? `|${aliasParts.join("|")}` : ""
    const hashIndex = rawTarget.indexOf("#")
    const baseTarget = hashIndex === -1 ? rawTarget : rawTarget.slice(0, hashIndex)
    const heading = hashIndex === -1 ? "" : rawTarget.slice(hashIndex)

    if (baseTarget.includes("/") || baseTarget.includes("\\") || /^[a-z]+:/i.test(baseTarget)) {
      return match
    }

    const resolved = slugMap.get(baseTarget)
    if (!resolved) return match
    return `[[${resolved}${heading}${alias}]]`
  })
}

const slugMap = await buildSlugMap()
const files = await walk(contentDir)
let changed = 0

for (const file of files) {
  const before = await readFile(file, "utf8")
  const after = rewriteMarkdown(before, slugMap)
  if (after !== before) {
    await writeFile(file, after, "utf8")
    changed += 1
  }
}

console.log(`rewrite-wikilinks: rewrote ${changed} of ${files.length} markdown files`)
