export interface Query {
  query<T = unknown>(sql: string, params?: any[]): Promise<{ rows: T[] }>;
}
export interface Tx extends Query {
  exec(sql: string): Promise<unknown>;
}
export interface Store extends Query {
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
}
