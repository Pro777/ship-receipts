import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scanTreeForLeakPatterns } from "../scripts/public-export-safety.mjs";

describe("public export safety scan", () => {
  it("accepts a clean export tree", async () => {
    const root = await mkdtemp(join(tmpdir(), "sr-export-safe-"));
    await mkdir(join(root, "examples"), { recursive: true });
    await writeFile(
      join(root, "README.md"),
      "See https://github.com/Pro777/ship-receipts for the public repo.\n",
      "utf8",
    );
    await writeFile(
      join(root, "examples", "receipt.json"),
      JSON.stringify({ version: "1.0", meta: { created_at: "2026-04-06T00:00:00Z" } }, null, 2),
      "utf8",
    );

    await expect(scanTreeForLeakPatterns(root)).resolves.toEqual([]);
  });

  it.each([
    "https://github.com/Pro777/ship-receipts",
    "git@github.com:Pro777/ship-receipts.git",
    "git+https://github.com/Pro777/ship-receipts.git",
    "https://github.com/Pro777/proofofship",
    "git@github.com:Pro777/proofofship.git",
    "https://github.com/Spitfire-Cowboy/ship-receipts",
    "git@github.com:Spitfire-Cowboy/ship-receipts.git",
    "https://github.com/Spitfire-Cowboy/proofofship",
  ])("accepts public export provenance from %s", async (sourceRepo) => {
    const root = await mkdtemp(join(tmpdir(), "sr-export-public-origin-"));
    await writeFile(join(root, "PUBLIC_EXPORT_META.json"), JSON.stringify({ source_repo: sourceRepo }));

    await expect(scanTreeForLeakPatterns(root)).resolves.toEqual([]);
  });

  it("still flags private repository references", async () => {
    const root = await mkdtemp(join(tmpdir(), "sr-export-leak-"));
    await mkdir(join(root, "docs"), { recursive: true });
    await writeFile(
      join(root, "docs", "notes.md"),
      [
        "Clone git@github.com:Pro777/ship-receipts-private.git for private work.",
        "Verifier notes mention https://github.com/Pro777/proofofship-private.",
        "Historical https://github.com/Spitfire-Cowboy/ship-receipts-private references are private too.",
      ].join("\n"),
      "utf8",
    );

    const findings = await scanTreeForLeakPatterns(root);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.path).toBe("docs/notes.md");
    expect(findings[0]?.matches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "private repo name" }),
        expect.objectContaining({ label: "private verifier repo name" }),
      ]),
    );
  });

  it.each([
    ["file:///tmp/receipt.json", "file URI"],
    ["/Users/builder/receipt.json", "macOS home path"],
    ["/home/builder/receipt.json", "Linux home path"],
    ["~/receipt.json", "tilde home path"],
  ])("still flags local provenance %s", async (sourceRepo, label) => {
    const root = await mkdtemp(join(tmpdir(), "sr-export-local-origin-"));
    await writeFile(join(root, "PUBLIC_EXPORT_META.json"), JSON.stringify({ source_repo: sourceRepo }));

    const findings = await scanTreeForLeakPatterns(root);
    expect(findings[0]?.matches).toContainEqual({ label, count: 1 });
  });
});
