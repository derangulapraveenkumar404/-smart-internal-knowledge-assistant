const chunkText = require("../services/chunkingService");

const text = `
Machine learning is widely used in mobile network optimization.
It can help predict signal strength and identify areas with poor coverage.
Tower placement can be optimized using historical network measurements.
These measurements may include RSRP, traffic data, frequency information,
antenna configuration, and other network parameters.
The objective is to improve coverage while reducing unnecessary infrastructure.
`;

const chunks = chunkText(text, 10, 2);

console.log("Total Chunks:", chunks.length);

chunks.forEach((chunk) => {
    console.log("\nChunk Index:", chunk.chunkIndex);
    console.log("Text:", chunk.text);
});