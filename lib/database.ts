import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

let database: DatabaseSync | undefined

export function getDatabase() {
  if (database) return database

  const dataDirectory = path.join(process.cwd(), 'data')
  mkdirSync(dataDirectory, { recursive: true })
  const filePath = path.join(dataDirectory, 'taskboard.sqlite')
  database = new DatabaseSync(filePath)
  database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;')
  database.exec(readFileSync(path.join(process.cwd(), 'server', 'schema.sql'), 'utf8'))

  const userCount = database.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }
  if (userCount.count === 0) {
    database.exec(readFileSync(path.join(process.cwd(), 'server', 'seed.sql'), 'utf8'))
  }

  return database
}

export function inTransaction<T>(operation: (db: DatabaseSync) => T): T {
  const db = getDatabase()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = operation(db)
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
