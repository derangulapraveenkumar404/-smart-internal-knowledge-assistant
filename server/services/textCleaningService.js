const cleanText = (text) => {
    if (!text) {
        return "";
    }

    return text
        .replace(/\s+/g, " ")
        .trim();
};

module.exports = cleanText;