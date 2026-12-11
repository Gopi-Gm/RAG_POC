import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import * as XLSX from 'xlsx';

export class DataProvider {
  static readJson<T = unknown>(filePath: string): T {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  }

  static readCsv(filePath: string): Record<string, string>[] {
    const raw = fs.readFileSync(filePath);
    return parse(raw, {
      columns: true,
      skip_empty_lines: true,
    }) as Record<string, string>[];
  }

  static readExcel(filePath: string): unknown[][] {
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    return XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as unknown[][];
  }
}
