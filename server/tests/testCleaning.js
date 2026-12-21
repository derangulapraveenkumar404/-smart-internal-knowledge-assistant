const cleanText = require("../services/textCleaningService");

const rawText = `
    Mobile Network Coverage Prediction Using

    Multi-Modal Model Based on Deep Neural
    Networks

    IEEE Access, 2024
`;

const cleanedText = cleanText(rawText);

console.log("Raw Text:");
console.log(rawText);

console.log("\nCleaned Text:");
console.log(cleanedText);