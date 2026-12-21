const CITATION_GROUP_PATTERN = /\[((?:Source\s*)?\d+(?:\s*,\s*(?:Source\s*)?\d+)*)\]/gi;

const stripInvalidCitations = (answer, sourceCount) => {
    if (typeof answer !== "string") {
        return "";
    }

    const count = Number(sourceCount) || 0;

    return answer
        .replace(CITATION_GROUP_PATTERN, (match, inner) => {
            const nums = inner
                .split(",")
                .map((part) => Number.parseInt(part.replace(/source\s*/i, "").trim(), 10))
                .filter((index) => Number.isInteger(index) && index >= 1 && index <= count);

            if (nums.length === 0) {
                return "";
            }

            return [...new Set(nums)].map((index) => `[${index}]`).join(" ");
        })
        .replace(/ {2,}/g, " ")
        .trim();
};

const collectCitationIndexes = (answer, sourceCount) => {
    const used = new Set();
    const count = Number(sourceCount) || 0;

    if (typeof answer !== "string" || count < 1) {
        return [];
    }

    const pattern = new RegExp(CITATION_GROUP_PATTERN.source, "gi");
    let match = pattern.exec(answer);

    while (match) {
        const parts = match[1].split(",");
        for (const part of parts) {
            const index = Number.parseInt(part.replace(/source\s*/i, "").trim(), 10);
            if (Number.isInteger(index) && index >= 1 && index <= count) {
                used.add(index);
            }
        }
        match = pattern.exec(answer);
    }

    return [...used].sort((a, b) => a - b);
};

module.exports = {
    stripInvalidCitations,
    collectCitationIndexes
};
