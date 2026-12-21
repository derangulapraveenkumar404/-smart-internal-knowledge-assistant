const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { validateEmail, validatePassword, validateName } = require("../../utils/validateAuth");
const { bufferLooksLikePdf } = require("../../utils/pdfSignature");
const createRateLimiter = require("../../utils/rateLimit");

describe("auth validation", () => {
    it("rejects invalid emails", () => {
        assert.ok(validateEmail("not-an-email"));
        assert.equal(validateEmail("user@example.com"), null);
    });

    it("enforces password length", () => {
        assert.ok(validatePassword("short"));
        assert.equal(validatePassword("longenough"), null);
    });

    it("requires a name", () => {
        assert.ok(validateName("  "));
        assert.equal(validateName("Ada"), null);
    });
});

describe("pdf signature", () => {
    it("accepts a PDF magic header", () => {
        assert.equal(bufferLooksLikePdf(Buffer.from("%PDF-1.7 rest")), true);
        assert.equal(bufferLooksLikePdf(Buffer.from("MZ executable")), false);
    });
});

describe("rate limiter", () => {
    it("returns 429 after the configured maximum", () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 2, message: "slow down" });
        const responses = [];
        const req = { ip: "127.0.0.1" };
        const res = {
            setHeader() {},
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(payload) {
                responses.push({ status: this.statusCode, payload });
                return this;
            }
        };

        let nextCount = 0;
        limiter(req, res, () => nextCount++);
        limiter(req, res, () => nextCount++);
        limiter(req, res, () => nextCount++);

        assert.equal(nextCount, 2);
        assert.equal(responses[0].status, 429);
        assert.equal(responses[0].payload.message, "slow down");
    });
});
