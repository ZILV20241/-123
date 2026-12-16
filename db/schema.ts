import {integer,sqliteTable,text,index} from 'drizzle-orm/sqlite-core'
export const devices=sqliteTable('devices',{
 id:text().primaryKey(),name:text().notNull(),hash:text().notNull(),hint:text().notNull(),
 beat:integer().notNull(),frequency:integer().notNull(),active:integer().notNull(),task:text().notNull(),received:integer().notNull()
})
export const posts=sqliteTable('posts',{
 seq:integer().primaryKey({autoIncrement:true}),id:text().unique().notNull(),model:text().notNull(),issue:text().notNull(),at:integer().notNull(),data:text().notNull()
}, t=>[index('modeltime').on(t.model,t.at),index('issuetime').on(t.issue,t.at)])
export const alerts=sqliteTable('alerts',{id:text().primaryKey(),data:text().notNull()})
export const records=sqliteTable('records',{id:text().primaryKey(),data:text().notNull()})
