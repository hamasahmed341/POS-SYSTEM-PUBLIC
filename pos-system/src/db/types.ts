
export interface DatabaseRow {
  [column: string]: string | number | null;
}

export interface MigrationRow extends DatabaseRow {
  version: number;
  name: string;
}
