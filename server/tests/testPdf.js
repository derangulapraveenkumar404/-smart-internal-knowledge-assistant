const extractTextFromPDF = require("../services/pdfService");

const filePath = process.argv[2] || process.env.TEST_PDF_PATH;

const testPDF = async () => {
    if (!filePath) {
        console.error("Usage: node tests/testPdf.js <path-to-pdf>");
        process.exitCode = 1;
        return;
    }

    try {
        const result = await extractTextFromPDF(filePath);
        console.log("Page Count:", result.pageCount);
        console.log("\nExtracted Text Preview:\n", result.text.substring(0, 2000));
    } catch (error) {
        console.error("Error:", error.message);
        process.exitCode = 1;
    }
};

testPDF();