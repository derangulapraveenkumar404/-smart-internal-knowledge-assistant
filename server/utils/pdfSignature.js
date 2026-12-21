const fs = require("fs");

const PDF_MAGIC = Buffer.from("%PDF-");

const bufferLooksLikePdf = (buffer) => {
    if (!Buffer.isBuffer(buffer) || buffer.length < PDF_MAGIC.length) {
        return false;
    }

    return buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC);
};

const fileLooksLikePdf = (filePath) => {
    const fd = fs.openSync(filePath, "r");

    try {
        const header = Buffer.alloc(PDF_MAGIC.length);
        const bytesRead = fs.readSync(fd, header, 0, PDF_MAGIC.length, 0);
        return bytesRead === PDF_MAGIC.length && header.equals(PDF_MAGIC);
    } finally {
        fs.closeSync(fd);
    }
};

module.exports = {
    PDF_MAGIC,
    bufferLooksLikePdf,
    fileLooksLikePdf
};
