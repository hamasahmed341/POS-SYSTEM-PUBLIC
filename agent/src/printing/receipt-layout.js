export function getReceiptLayoutSpec(paperWidthMm) {
    if (paperWidthMm === 58) {
        return {
            paperWidthMm: 58,
            columns: 32,
            itemNameWidth: 20,
            amountWidth: 11,
        };
    }
    return {
        paperWidthMm: 80,
        columns: 48,
        itemNameWidth: 34,
        amountWidth: 13,
    };
}
export function padLeft(text, width) {
    const clean = text.trim();
    if (clean.length >= width) {
        return clean.slice(clean.length - width);
    }
    return `${" ".repeat(width - clean.length)}${clean}`;
}
export function padRight(text, width) {
    const clean = text.trim();
    if (clean.length >= width) {
        return clean.slice(0, width);
    }
    return `${clean}${" ".repeat(width - clean.length)}`;
}
export function centerText(text, columns) {
    const clean = text.trim();
    if (clean.length >= columns) {
        return clean.slice(0, columns);
    }
    const leftPad = Math.floor((columns - clean.length) / 2);
    const rightPad = columns - clean.length - leftPad;
    return `${" ".repeat(leftPad)}${clean}${" ".repeat(rightPad)}`;
}
export function formatLeftRightLine(left, right, columns) {
    const cleanRight = right.trim();
    const maxLeft = Math.max(1, columns - cleanRight.length - 1);
    const cleanLeft = left.trim().slice(0, maxLeft);
    const gap = Math.max(1, columns - cleanLeft.length - cleanRight.length);
    return `${cleanLeft}${" ".repeat(gap)}${cleanRight}`;
}
export function buildFormattedReceiptLines(receipt, paperWidthMm) {
    const spec = getReceiptLayoutSpec(paperWidthMm);
    const divider = "-".repeat(spec.columns);
    const doubleDivider = "=".repeat(spec.columns);
    const headerLines = [centerText(receipt.storeName, spec.columns)];
    if (receipt.storeAddress && receipt.storeAddress.trim().length > 0) {
        headerLines.push(centerText(receipt.storeAddress, spec.columns));
    }
    if (receipt.storePhone && receipt.storePhone.trim().length > 0) {
        headerLines.push(centerText(receipt.storePhone, spec.columns));
    }
    headerLines.push(divider);
    const formattedDate = Number.isNaN(Date.parse(receipt.date))
        ? receipt.date
        : new Date(receipt.date).toISOString().replace("T", " ").slice(0, 19);
    const metaLines = [
        formatLeftRightLine("Receipt:", receipt.receiptNo, spec.columns),
        formatLeftRightLine("Date:", formattedDate, spec.columns),
        divider,
    ];
    const itemLines = [];
    for (const item of receipt.items) {
        const qtyPrefix = `${item.quantity}x `;
        const nameAvail = Math.max(6, spec.itemNameWidth - qtyPrefix.length);
        const wrappedName = `${qtyPrefix}${item.name.trim().slice(0, nameAvail)}`;
        const lineTotalFormatted = `${receipt.currency} ${item.total}`;
        itemLines.push(formatLeftRightLine(wrappedName, lineTotalFormatted, spec.columns));
        if (item.unitPrice) {
            itemLines.push(`  ${padRight(`@ ${receipt.currency} ${item.unitPrice}`, spec.columns - 2)}`);
        }
    }
    itemLines.push(divider);
    const summaryLines = [
        formatLeftRightLine("Subtotal", `${receipt.currency} ${receipt.subtotal}`, spec.columns),
        formatLeftRightLine("Discount", `${receipt.currency} ${receipt.discount}`, spec.columns),
        formatLeftRightLine("Tax", `${receipt.currency} ${receipt.tax}`, spec.columns),
        doubleDivider,
        formatLeftRightLine("TOTAL", `${receipt.currency} ${receipt.total}`, spec.columns),
        doubleDivider,
    ];
    const paymentLines = [
        formatLeftRightLine("Payment:", receipt.paymentMethod, spec.columns),
        formatLeftRightLine("Paid:", `${receipt.currency} ${receipt.paidAmount}`, spec.columns),
    ];
    const footerLines = [
        "",
        centerText(receipt.footerNote && receipt.footerNote.trim().length > 0
            ? receipt.footerNote
            : "Thank you for your business!", spec.columns),
    ];
    return {
        spec,
        headerLines,
        metaLines,
        itemLines,
        summaryLines,
        paymentLines,
        footerLines,
    };
}
