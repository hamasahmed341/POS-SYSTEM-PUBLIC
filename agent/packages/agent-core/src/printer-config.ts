
import { z } from 'zod';
import {
  mkdir,
  readFile,
  rename,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

const WindowsPrinterConfigSchema = z.object({
  mode: z.literal('windows'),
  printerName: z.string().trim().min(1).max(256),
});

const NetworkPrinterConfigSchema = z.object({
  mode: z.literal('network'),
  host: z.string().trim().min(1).max(253),
  port: z.number().int().min(1).max(65535).default(9100),
  connectTimeoutMs: z.number().int().min(1000).max(30000).default(5000),
});

export const PrinterConfigSchema = z.discriminatedUnion('mode', [
  WindowsPrinterConfigSchema,
  NetworkPrinterConfigSchema,
]);

export type PrinterConfig = z.infer<typeof PrinterConfigSchema>;

const ConfigFileSchema = z.object({
  version: z.literal(1),
  printer: PrinterConfigSchema,
  updatedAt: z.string().datetime(),
});

export interface PrinterConfigStoreOptions {
  filePath: string;
}

export class PrinterConfigStore {
  private readonly filePath: string;

  constructor(options: PrinterConfigStoreOptions) {
    if (!options.filePath.trim()) {
      throw new Error('Printer configuration file path is required');
    }

    this.filePath = path.resolve(options.filePath);
  }

  async load(): Promise<PrinterConfig | null> {
    let content: string;

    try {
      content = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') {
        return null;
      }

      throw new Error(
        `Could not read printer configuration: ${getErrorMessage(error)}`,
      );
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error('Printer configuration contains invalid JSON');
    }

    const result = ConfigFileSchema.safeParse(parsed);

    if (!result.success) {
      throw new Error(
        `Printer configuration is invalid: ${result.error.issues
          .map(issue => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ')}`,
      );
    }

    return result.data.printer;
  }

  async save(config: PrinterConfig): Promise<void> {
    const validated = PrinterConfigSchema.safeParse(config);

    if (!validated.success) {
      throw new Error(
        `Invalid printer configuration: ${validated.error.issues
          .map(issue => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ')}`,
      );
    }

    const directory = path.dirname(this.filePath);
    const temporaryPath = `${this.filePath}.${process.pid}.tmp`;

    const fileContent = JSON.stringify(
      {
        version: 1,
        printer: validated.data,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    );

    await mkdir(directory, { recursive: true });

    try {
      await writeFile(temporaryPath, fileContent, {
        encoding: 'utf8',
        flag: 'w',
        mode: 0o600,
      });

      await rename(temporaryPath, this.filePath);
    } catch (error) {
      await this.removeTemporaryFile(temporaryPath);

      throw new Error(
        `Could not save printer configuration: ${getErrorMessage(error)}`,
      );
    }
  }

  async clear(): Promise<void> {
    try {
      await this.removeFile(this.filePath);
    } catch (error) {
      throw new Error(
        `Could not clear printer configuration: ${getErrorMessage(error)}`,
      );
    }
  }

  private async removeTemporaryFile(filePath: string): Promise<void> {
    try {
      await this.removeFile(filePath);
    } catch {
      // Preserve the original write/rename error.
    }
  }

  private async removeFile(filePath: string): Promise<void> {
    const { unlink } = await import('node:fs/promises');

    try {
      await unlink(filePath);
    } catch (error) {
      if (!isNodeError(error) || error.code !== 'ENOENT') {
        throw error;
      }
    }
  }
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
