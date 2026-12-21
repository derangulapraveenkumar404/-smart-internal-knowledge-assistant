const findSentenceBoundaryEnd = (words, start, defaultEnd) => {
    const windowLength = defaultEnd - start;
    if (windowLength < 40 || defaultEnd >= words.length) {
        return defaultEnd;
    }

    const minEnd = start + Math.floor(windowLength * 0.75);
    for (let i = defaultEnd - 1; i >= minEnd; i--) {
        if (/[.!?]["')\]]*$/.test(words[i])) {
            return i + 1;
        }
    }

    return defaultEnd;
};

const chunkWordList = (words, chunkSize = 500, overlap = 50) => {
    const safeChunkSize = Math.max(1, Number.parseInt(chunkSize, 10) || 500);
    const parsedOverlap = Number.parseInt(overlap, 10);
    const safeOverlap = Number.isFinite(parsedOverlap)
        ? Math.max(0, Math.min(parsedOverlap, safeChunkSize - 1))
        : Math.min(50, safeChunkSize - 1);

    const chunks = [];
    let start = 0;

    while (start < words.length) {
        const rawEnd = Math.min(start + safeChunkSize, words.length);
        const end = findSentenceBoundaryEnd(words, start, rawEnd);
        const chunkWords = words.slice(start, end);

        if (chunkWords.length > 0) {
            chunks.push(chunkWords.join(" "));
        }

        if (end >= words.length) {
            break;
        }

        const nextStart = end - safeOverlap;
        start = nextStart > start ? nextStart : end;
    }

    return chunks;
};

const chunkText = (text, chunkSize = 500, overlap = 50) => {
    if (!text) {
        return [];
    }

    const words = String(text)
        .trim()
        .split(/\s+/)
        .filter((word) => word.length > 0);

    return chunkWordList(words, chunkSize, overlap).map((chunkTextValue, chunkIndex) => ({
        chunkIndex,
        text: chunkTextValue
    }));
};

const chunkPages = (pages, chunkSize = 500, overlap = 50) => {
    if (!pages || pages.length === 0) {
        return [];
    }

    const allChunks = [];
    let globalIndex = 0;

    for (const page of pages) {
        const pageText = page.text ? String(page.text).trim() : "";
        if (!pageText) continue;

        const words = pageText.split(/\s+/).filter((w) => w.length > 0);
        const pageChunks = chunkWordList(words, chunkSize, overlap);

        for (const chunkTextValue of pageChunks) {
            allChunks.push({
                chunkIndex: globalIndex,
                pageNumber: page.pageNumber,
                text: chunkTextValue
            });
            globalIndex++;
        }
    }

    return allChunks;
};

module.exports = chunkText;
module.exports.chunkText = chunkText;
module.exports.chunkPages = chunkPages;