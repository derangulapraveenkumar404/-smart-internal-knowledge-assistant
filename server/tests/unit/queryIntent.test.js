const { test } = require("node:test");
const assert = require("node:assert");
const { detectQueryIntent } = require("../../services/queryIntentService");

test("overview questions are detected", () => {
    const overviewQuestions = [
        "What does this PDF tell?",
        "Which topics should I learn?",
        "Summarize this document.",
        "Explain the important topics.",
        "Give me a learning roadmap based on this PDF.",
        "List the key points",
        "What is this document about?",
        "Describe the document",
        "What should I study first?",
        "Give me a high-level overview",
        "Summarise the file",
        "What is in this pdf"
    ];

    for (const question of overviewQuestions) {
        assert.equal(detectQueryIntent(question), "overview", `expected overview: ${question}`);
    }
});

test("specific lookups are not treated as overviews", () => {
    const lookupQuestions = [
        "Explain dynamic programming",
        "What is the time complexity of merge sort?",
        "How do I detect a cycle in a linked list?",
        "What does the paper say about antenna tilt?",
        "Which model reported lower error?",
        "Find the definition of a binary search tree"
    ];

    for (const question of lookupQuestions) {
        assert.equal(detectQueryIntent(question), "lookup", `expected lookup: ${question}`);
    }
});

test("empty and non-string input falls back to lookup", () => {
    assert.equal(detectQueryIntent(""), "lookup");
    assert.equal(detectQueryIntent(null), "lookup");
    assert.equal(detectQueryIntent(undefined), "lookup");
});
