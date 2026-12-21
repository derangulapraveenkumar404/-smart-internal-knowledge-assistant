const { test } = require("node:test");
const assert = require("node:assert");
const createRateLimiter = require("../../utils/rateLimit");

const makeReq = (ip) => ({ ip, socket: { remoteAddress: ip } });
const makeRes = () => {
    const res = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(key, value) {
            this.headers[key] = value;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        }
    };
    return res;
};

test("allows requests up to the configured maximum", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 2 });
    const req = makeReq("10.0.0.1");

    for (let i = 0; i < 2; i++) {
        const res = makeRes();
        let called = false;
        limiter(req, res, () => { called = true; });
        assert.equal(called, true);
        assert.equal(res.statusCode, 200);
    }
});

test("blocks requests above the maximum with 429 and Retry-After", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1, message: "slow down" });
    const req = makeReq("10.0.0.2");

    limiter(req, makeRes(), () => {});

    const res = makeRes();
    let called = false;
    limiter(req, res, () => { called = true; });

    assert.equal(called, false);
    assert.equal(res.statusCode, 429);
    assert.equal(res.body.message, "slow down");
    assert.ok(res.headers["Retry-After"]);
});

test("tracks clients independently and resets after the window", async () => {
    const limiter = createRateLimiter({ windowMs: 40, max: 1 });

    limiter(makeReq("10.0.0.3"), makeRes(), () => {});

    const otherClient = makeRes();
    let otherCalled = false;
    limiter(makeReq("10.0.0.4"), otherClient, () => { otherCalled = true; });
    assert.equal(otherCalled, true, "a different IP must have its own budget");

    const blocked = makeRes();
    limiter(makeReq("10.0.0.3"), blocked, () => {});
    assert.equal(blocked.statusCode, 429);

    await new Promise((resolve) => setTimeout(resolve, 60));

    const afterWindow = makeRes();
    let afterCalled = false;
    limiter(makeReq("10.0.0.3"), afterWindow, () => { afterCalled = true; });
    assert.equal(afterCalled, true, "counter must reset after the window expires");
});
