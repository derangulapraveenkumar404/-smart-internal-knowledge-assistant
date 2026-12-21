const MAX_CHUNK_CHARS = 1800;
const MAX_CONTEXT_CHARS = 12000;

const buildContext = (results, options = {}) => {
    const requestedMax = Number(options.maxChars);
    const maxChars = Number.isFinite(requestedMax) && requestedMax > 0 ? requestedMax : MAX_CONTEXT_CHARS;

    if (!results || results.length === 0) {
        return "";
    }

    const parts = [];
    let used = 0;

    for (let index = 0; index < results.length; index++) {
        const result = results[index];
        const text = String(result.text || "").trim().slice(0, MAX_CHUNK_CHARS);

        if (!text) {
            continue;
        }

        const docLabel = result.fileName
            ? `Document: "${result.fileName}", Page: ${result.pageNumber || 1}`
            : `Document ID: ${result.documentId || "Unknown"}`;

        const block = `[Source ${index + 1}] (${docLabel}, Chunk: ${result.chunkIndex}):\n${text}`;

        if (used + block.length > maxChars) {
            break;
        }

        parts.push(block);
        used += block.length;
    }

    return parts.join("\n\n");
};

module.exports = buildContext;
module.exports.MAX_CHUNK_CHARS = MAX_CHUNK_CHARS;
module.exports.MAX_CONTEXT_CHARS = MAX_CONTEXT_CHARS;
