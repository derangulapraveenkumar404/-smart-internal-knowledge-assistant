const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { stripInvalidCitations, collectCitationIndexes } = require("../../utils/citations");
const buildContext = require("../../services/contextService");

describe("stripInvalidCitations", () => {
    it("keeps in-range citations and removes invented ones", () => {
        const cleaned = stripInvalidCitations("Claim [1] and fake [9] plus [Source 2].", 2);
        assert.match(cleaned, /\[1\]/);
        assert.match(cleaned, /\[2\]/);
        assert.doesNotMatch(cleaned, /\[9\]/);
    });

    it("removes all citations when there are no sources", () => {
        const cleaned = stripInvalidCitations("Answer [1] [2]", 0);
        assert.doesNotMatch(cleaned, /\[\d+\]/);
    });

    it("handles comma-separated citation groups safely", () => {
        const cleaned = stripInvalidCitations("Evidence [1, 2, 9] and [Source 2, Source 10].", 2);
        assert.match(cleaned, /\[1\]/);
        assert.match(cleaned, /\[2\]/);
        assert.doesNotMatch(cleaned, /\[9\]/);
        assert.doesNotMatch(cleaned, /\[10\]/);
    });
});

describe("collectCitationIndexes", () => {
    it("returns sorted unique valid indexes", () => {
        assert.deepEqual(collectCitationIndexes("See [2] and [1] and [2]", 3), [1, 2]);
    });
});

describe("buildContext", () => {
    it("returns empty string for no results", () => {
        assert.equal(buildContext([]), "");
    });

    it("labels sources with document and page", () => {
        const context = buildContext([
            { fileName: "policy.pdf", pageNumber: 4, chunkIndex: 0, text: "Leave policy" }
        ]);
        assert.match(context, /\[Source 1\]/);
        assert.match(context, /policy\.pdf/);
        assert.match(context, /Page: 4/);
    });
});
