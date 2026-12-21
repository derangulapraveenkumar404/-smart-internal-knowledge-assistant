/**
 * Query intent detection.
 *
 * Similarity search answers "find the passage that matches these words".
 * Overview questions ("summarize this document", "which topics should I learn")
 * ask for coverage instead, and a top-K similarity cut returns a sliver of the
 * document or nothing at all. Those questions are routed to document-scope
 * retrieval, which samples chunks across the whole document.
 */

const OVERVIEW_PATTERNS = [
    /\b(summari[sz]e|summarization|summary|overview|outline|tl;?dr)\b/i,
    // "What does this PDF tell?" is an overview; "What does the paper say about X?" is not.
    /\bwhat (does|is) (this|the|my|your) (pdf|document|file|paper|doc)\b(?!\s+\w+\s+about\b)/i,
    /\bwhat('s| is) (this|it) about\b/i,
    /\b(describe|explain) (the|this) (document|pdf|file|paper)\b/i,
    /\b(contents|table of contents|sections|chapters)\b/i,
    /\b(list|name|which|what)\b[^?]{0,40}\b(topics?|subjects?|themes?|key points|main (points|ideas|concepts|topics)|takeaways)\b/i,
    /\b(topics?|subjects?|themes?)\b[^?]{0,40}\b(cover(ed|s)?|includ(e|ed|es)|learn|study|should)\b/i,
    /\b(important|key|main|major|core) (topics?|concepts?|ideas?|points?|takeaways?)\b/i,
    /\b(roadmap|study plan|learning path|learning plan|curriculum|syllabus)\b/i,
    /\b(where|how) (do|should) i (start|begin)\b/i,
    /\bwhat should i (learn|study|focus on)\b/i,
    /\b(high[- ]level|overall)\b/i,
    /\bwhat is in (this|the) (pdf|document|file)\b/i
];

const detectQueryIntent = (question) => {
    const text = typeof question === "string" ? question.trim() : "";

    if (!text) {
        return "lookup";
    }

    return OVERVIEW_PATTERNS.some((pattern) => pattern.test(text)) ? "overview" : "lookup";
};

module.exports = { detectQueryIntent, OVERVIEW_PATTERNS };
