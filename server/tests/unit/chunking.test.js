const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { chunkText, chunkPages } = require("../../services/chunkingService");
const cleanText = require("../../services/textCleaningService");

describe("chunkText", () => {
    it("returns empty array for empty text", () => {
        assert.deepEqual(chunkText(""), []);
        assert.deepEqual(chunkText(null), []);
    });

    it("preserves overlap between consecutive chunks", () => {
        const words = Array.from({ length: 20 }, (_, i) => `w${i}`).join(" ");
        const chunks = chunkText(words, 10, 2);
        assert.ok(chunks.length >= 2);
        const firstTail = chunks[0].text.split(" ").slice(-2).join(" ");
        const secondHead = chunks[1].text.split(" ").slice(0, 2).join(" ");
        assert.equal(firstTail, secondHead);
    });

    it("avoids infinite loops when overlap >= chunkSize and avoids duplicate tail chunks", () => {
        const words = Array.from({ length: 10 }, (_, i) => `w${i}`).join(" ");
        assert.equal(chunkText(words, 10, 2).length, 1);
        const safeChunks = chunkText(words, 5, 10);
        assert.ok(safeChunks.length >= 2 && safeChunks.length <= 10);
    });

    it("prefers sentence boundaries for larger chunk windows", () => {
        const sentenceA = Array.from({ length: 42 }, (_, i) => `a${i}`).join(" ") + ".";
        const sentenceB = Array.from({ length: 20 }, (_, i) => `b${i}`).join(" ") + ".";
        const chunks = chunkText(`${sentenceA} ${sentenceB}`, 50, 5);
        assert.ok(chunks[0].text.endsWith("."));
    });
});

describe("chunkPages", () => {
    it("keeps page numbers on generated chunks", () => {
        const chunks = chunkPages([
            { pageNumber: 3, text: "alpha beta gamma delta epsilon zeta" }
        ], 4, 1);
        assert.ok(chunks.length > 0);
        assert.equal(chunks[0].pageNumber, 3);
    });

    it("skips empty pages", () => {
        const chunks = chunkPages([
            { pageNumber: 1, text: "   " },
            { pageNumber: 2, text: "hello world" }
        ], 10, 1);
        assert.equal(chunks.length, 1);
        assert.equal(chunks[0].pageNumber, 2);
    });
});

describe("cleanText", () => {
    it("collapses whitespace", () => {
        assert.equal(cleanText("  hello   \n world  "), "hello world");
    });
});
