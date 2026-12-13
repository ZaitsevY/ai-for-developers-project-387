import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Mutex } from "async-mutex";
import type { Low } from "lowdb";
import { JSONFilePreset } from "lowdb/node";
import { databaseSchema, type DatabaseShape } from "../domain/schemas.js";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class Database {
  private readonly mutex = new Mutex();

  private constructor(private readonly db: Low<DatabaseShape>) {}

  static async open(dataDir: string, seedFile: string): Promise<Database> {
    await mkdir(dataDir, { recursive: true });
    const file = path.join(dataDir, "db.json");

    let seed: DatabaseShape;
    try {
      const raw = await readFile(seedFile, "utf8");
      seed = databaseSchema.parse(JSON.parse(raw));
    } catch (error) {
      throw new Error(`Не удалось прочитать seed-файл ${seedFile}: ${errorMessage(error)}`, {
        cause: error,
      });
    }

    let db: Low<DatabaseShape>;
    try {
      db = await JSONFilePreset<DatabaseShape>(file, seed);
    } catch (error) {
      throw new Error(`Не удалось прочитать файл данных ${file}: ${errorMessage(error)}`, {
        cause: error,
      });
    }

    try {
      db.data = databaseSchema.parse(db.data);
    } catch (error) {
      throw new Error(`Файл данных ${file} не соответствует схеме: ${errorMessage(error)}`, {
        cause: error,
      });
    }

    return new Database(db);
  }

  get data(): DatabaseShape {
    return this.db.data;
  }

  runExclusive<T>(callback: () => Promise<T> | T): Promise<T> {
    return this.mutex.runExclusive(callback);
  }

  async mutate<T>(callback: (data: DatabaseShape) => T): Promise<T> {
    let result!: T;
    await this.db.update((data) => {
      result = callback(data);
    });
    return result;
  }
}
