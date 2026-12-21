const fs = require("fs/promises");
const { PDFParse } = require("pdf-parse");

const extractTextFromPDF = async (filePath) => {
    let parser;

    try {
        const dataBuffer = await fs.readFile(filePath);

        if (!dataBuffer || dataBuffer.length === 0) {
            throw new Error("PDF file is empty");
        }

        parser = new PDFParse({
            data: dataBuffer
        });

        const result = await parser.getText();

        const info = await parser.getInfo({
            parsePageInfo: true
        });

        const pages = (result.pages || []).map((p, idx) => ({
            pageNumber: p.num || idx + 1,
            text: p.text || ""
        }));

        return {
            text: result.text || "",
            pageCount: info.total || pages.length || 0,
            pages
        };

    } catch (error) {
        console.error("PDF extraction error:", error.message || error);
        throw new Error("Failed to extract text from PDF");

    } finally {
        if (parser) {
            await parser.destroy().catch(() => {});
        }
    }
};

module.exports = extractTextFromPDF;