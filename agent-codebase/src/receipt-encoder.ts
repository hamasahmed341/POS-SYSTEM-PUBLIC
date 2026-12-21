import {
    ReceiptSnapshot,
    validateReceiptSnapshot
} from "./receipt-schema";

export type PaperWidth = 58 | 80;

export interface EncoderOptions {
    paperWidth: PaperWidth;
    autoCut: boolean;
}

export interface EncodedReceipt {
    bytes: Buffer;
    warnings: string[];
}

const ESC = 0x1b;
const GS = 0x1d;

function command(...bytes: number[]): Buffer {
    return Buffer.from(bytes);
}

function textBytes(
    value: string,
    warnings: Set<string>
): Buffer {
    let output = "";

    for (const character of value) {
        const code = character.codePointAt(0) ?? 0;

        if (code >= 32 && code <= 126) {
            output += character;
        } else if (character === "\n" || character === "\r") {
            output += character;
        } else {
            output += "?";
            warnings.add(
                "Some characters are not supported by the configured printer code page and were replaced with '?'."
            );
        }
    }

    return Buffer.from(output, "ascii");
}

function line(
    value: string,
    warnings: Set<string>
): Buffer {
    return Buffer.concat([
        textBytes(value, warnings),
        Buffer.from([0x0a])
    ]);
}

function wrapText(
    value: string,
    width: number
): string[] {
    const words = value.split(/\s+/);
    const lines: string[] = [];
    let current = "";

    for (const word of words) {
        if (!word) {
            continue;
        }

        if (word.length > width) {
            if (current) {
                lines.push(current);
                current = "";
            }

            for (let i = 0; i < word.length; i += width) {
                lines.push(word.slice(i, i + width));
            }

            continue;
        }

        const candidate = current
            ? `${current} ${word}`
            : word;

        if (candidate.length > width) {
            lines.push(current);
            current = word;
        } else {
            current = candidate;
        }
    }

    if (current) {
        lines.push(current);
    }

    return lines;
}

function alignedColumns(
    left: string,
    right: string,
    width: number
): string {
    const safeLeft = left.slice(0, width);
    const safeRight = right.slice(0, width);

    const spaces = Math.max(
        1,
        width - safeLeft.length - safeRight.length
    );

    return safeLeft + " ".repeat(spaces) + safeRight;
}

function separator(width: number): string {
    return "-".repeat(width);
}

function appendQrCode(
    data: string,
    warnings: Set<string>
): Buffer {
    const qrData = textBytes(data, warnings);

    if (qrData.length === 0 || qrData.length > 1800) {
        throw new Error("QR data length is invalid.");
    }

    const storeLength = qrData.length + 3;

    return Buffer.concat([
        // Select QR model 2.
        command(
            GS, 0x28, 0x6b,
            0x04, 0x00,
            0x31, 0x41, 0x32, 0x00
        ),

        // Module size.
        command(
            GS, 0x28, 0x6b,
            0x03, 0x00,
            0x31, 0x43, 0x06
        ),

        // Error correction level M.
        command(
            GS, 0x28, 0x6b,
            0x03, 0x00,
            0x31, 0x45, 0x31
        ),

        // Store QR data.
        command(
            GS, 0x28, 0x6b,
            storeLength & 0xff,
            (storeLength >> 8) & 0xff,
            0x31, 0x50, 0x30
        ),
        qrData,

        // Print QR code.
        command(
            GS, 0x28, 0x6b,
            0x03, 0x00,
            0x31, 0x51, 0x30
        ),
        command(0x0a)
    ]);
}

export function encodeReceipt(
    payload: unknown,
    options: EncoderOptions
): EncodedReceipt {
    const receipt: ReceiptSnapshot =
        validateReceiptSnapshot(payload);

    const width = options.paperWidth === 58 ? 32 : 48;
    const warnings = new Set<string>();
    const output: Buffer[] = [];

    output.push(
        command(ESC, 0x40), // Initialize printer.
        command(ESC, 0x61, 0x01) // Center alignment.
    );

    output.push(
        command(ESC, 0x21, 0x30),
        line(receipt.store.name, warnings),
        command(ESC, 0x21, 0x00)
    );

    if (receipt.store.code) {
        output.push(line(receipt.store.code, warnings));
    }

    for (const value of [
        receipt.store.address,
        receipt.store.city,
        receipt.store.phone
    ]) {
        if (value) {
            for (const wrapped of wrapText(value, width)) {
                output.push(line(wrapped, warnings));
            }
        }
    }

    output.push(
        line(separator(width), warnings),
        line("SALES RECEIPT", warnings),
        line(`Receipt: ${receipt.receipt.receiptNo}`, warnings),
        line(`Date: ${receipt.receipt.soldAt}`, warnings),
        line(`Terminal: ${receipt.terminal.name}`, warnings)
    );

    if (receipt.terminal.code) {
        output.push(
            line(`Terminal code: ${receipt.terminal.code}`, warnings)
        );
    }

    output.push(
        command(ESC, 0x61, 0x00),
        line(separator(width), warnings)
    );

    for (const item of receipt.items) {
        for (const wrapped of wrapText(item.productName, width)) {
            output.push(line(wrapped, warnings));
        }

        if (item.sku) {
            output.push(line(`SKU: ${item.sku}`, warnings));
        }

        output.push(
            line(
                alignedColumns(
                    `${item.quantity} x ${item.unitPrice}`,
                    item.totalAmount,
                    width
                ),
                warnings
            )
        );

        if (item.discountAmount !== "0" &&
            item.discountAmount !== "0.00") {
            output.push(
                line(
                    alignedColumns("Discount", item.discountAmount, width),
                    warnings
                )
            );
        }

        if (item.taxAmount !== "0" &&
            item.taxAmount !== "0.00") {
            const taxLabel = item.taxAuthority
                ? `${item.taxAuthority} tax`
                : "Tax";

            output.push(
                line(
                    alignedColumns(taxLabel, item.taxAmount, width),
                    warnings
                )
            );
        }
    }

    output.push(line(separator(width), warnings));

    const totals = [
        ["Subtotal", receipt.totals.subtotal],
        ["Discount", receipt.totals.discountAmount],
        ["Tax", receipt.totals.taxAmount],
        ["FBR tax", receipt.totals.fbrTaxAmount],
        ["PRA tax", receipt.totals.praTaxAmount]
    ] as const;

    for (const [label, amount] of totals) {
        output.push(
            line(
                alignedColumns(label, amount, width),
                warnings
            )
        );
    }

    output.push(
        command(ESC, 0x21, 0x30),
        line(
            alignedColumns("TOTAL", receipt.totals.totalAmount, width),
            warnings
        ),
        command(ESC, 0x21, 0x00),
        line(separator(width), warnings)
    );

    for (const payment of receipt.payments) {
        output.push(
            line(
                alignedColumns(
                    payment.method,
                    payment.amount,
                    width
                ),
                warnings
            )
        );

        if (payment.tenderedAmount) {
            output.push(
                line(
                    alignedColumns(
                        "Tendered",
                        payment.tenderedAmount,
                        width
                    ),
                    warnings
                )
            );
        }

        if (payment.changeAmount !== "0" &&
            payment.changeAmount !== "0.00") {
            output.push(
                line(
                    alignedColumns(
                        "Change",
                        payment.changeAmount,
                        width
                    ),
                    warnings
                )
            );
        }

        if (payment.reference) {
            for (const wrapped of wrapText(
                `Reference: ${payment.reference}`,
                width
            )) {
                output.push(line(wrapped, warnings));
            }
        }
    }

    if (receipt.fiscal?.number) {
        output.push(
            line(separator(width), warnings),
            line(`Fiscal no: ${receipt.fiscal.number}`, warnings)
        );
    }

    if (receipt.fiscal?.qrCode) {
        output.push(
            command(ESC, 0x61, 0x01),
            appendQrCode(receipt.fiscal.qrCode, warnings),
            command(ESC, 0x61, 0x00)
        );
    }

    if (receipt.notes) {
        output.push(
            line(separator(width), warnings),
            line("Notes:", warnings)
        );

        for (const wrapped of wrapText(receipt.notes, width)) {
            output.push(line(wrapped, warnings));
        }
    }

    output.push(
        command(ESC, 0x61, 0x01),
        line("Thank you", warnings),
        command(ESC, 0x61, 0x00),
        command(0x0a, 0x0a, 0x0a)
    );

    if (options.autoCut) {
        output.push(command(GS, 0x56, 0x00));
    }

    return {
        bytes: Buffer.concat(output),
        warnings: [...warnings]
    };
}

export function encodeTestReceipt(
    options: EncoderOptions
): EncodedReceipt {
    const width = options.paperWidth === 58 ? 32 : 48;
    const warnings = new Set<string>();

    const output = [
        command(ESC, 0x40),
        command(ESC, 0x61, 0x01),
        line("SUPERSTORE POS", warnings),
        line("PRINTER TEST", warnings),
        command(ESC, 0x61, 0x00),
        line(separator(width), warnings),
        line("Printer communication successful.", warnings),
        line(`Paper width: ${options.paperWidth}mm`, warnings),
        line(new Date().toISOString(), warnings),
        line(separator(width), warnings),
        command(0x0a, 0x0a, 0x0a)
    ];

    if (options.autoCut) {
        output.push(command(GS, 0x56, 0x00));
    }

    return {
        bytes: Buffer.concat(output),
        warnings: [...warnings]
    };
}