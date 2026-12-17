import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {ingest,digest} from '../lib/gateway.js'
import {clean,defaults,example} from '../lib/core.js'
let sql=new DatabaseSync(':memory:')
sql.exec(readFileSync('./drizzle/0000_absent_squadron_sinister.sql','utf8'))
const db={prepare:s=>({bind:(...a)=>({first:()=>sql.prepare(s).get(...a),run:()=>({meta:sql.prepare(s).run(...a)})})}),batch:ops=>ops.map(o=>o.run())}
let token=crypto.randomUUID()
sql.prepare("INSERT INTO devices VALUES('usb-01','test',?,'x',0,60,1,'',0)").run(await digest(token))
sql.prepare("INSERT INTO records VALUES('live:rules',?)").run(JSON.stringify({...defaults,count:2}))
const push=(body,key=token)=>ingest(new Request('https://test.local',{method:'POST',headers:{'x-api-key':key},body:JSON.stringify(body)}),db)
assert.equal((await push(example,'bad')).status,401)
assert.equal((await push({deviceId:example.deviceId})).status,200)
assert.ok(sql.prepare('SELECT beat FROM devices').get().beat>0)
const first=structuredClone(example)
first.items[0].text+=' 我要维权'
assert.equal((await (await push(first)).json()).inserted,2)
assert.equal((await (await push(first)).json()).duplicates,2)
assert.equal(sql.prepare('SELECT count(*) num FROM posts').get().num,2)
assert.equal(sql.prepare('SELECT count(*) num FROM alerts').get().num,4)
assert.equal(JSON.parse(sql.prepare('SELECT data FROM posts WHERE seq=2').get().data).model,'P20 Pro')
let legacy=JSON.parse(sql.prepare("SELECT data FROM posts WHERE id='xhs:note-1001'").get().data)
delete legacy.url
sql.prepare("UPDATE posts SET data=? WHERE id='xhs:note-1001'").run(JSON.stringify(legacy))
const backfill=structuredClone(example)
backfill.items[0].text+=' 我要维权'
backfill.items[0].url='https://www.xiaohongshu.com/explore/example-note'
assert.equal((await (await push(backfill)).json()).duplicates,2)
assert.equal(JSON.parse(sql.prepare("SELECT data FROM posts WHERE id='xhs:note-1001'").get().data).url,backfill.items[0].url)
const noUrl=structuredClone(example)
noUrl.items=noUrl.items.slice(0,1)
delete noUrl.items[0].url
assert.equal((await push(noUrl)).status,400)
const badDomain=structuredClone(example)
badDomain.items=badDomain.items.slice(0,1)
badDomain.items[0].url='https://example.com/fake-note'
assert.equal((await push(badDomain)).status,400)
const promo=structuredClone(example)
promo.items=[{...promo.items[0],sourceId:'promo-note',title:'石头P30员工内购',text:'到手补贴价，团购折扣还可以叠加国补',url:'https://www.xiaohongshu.com/explore/promo-note'}]
assert.equal((await push(promo)).status,400)
const sameUrl=structuredClone(example)
sameUrl.items=[{...sameUrl.items[0],sourceId:'different-id',title:'同一篇笔记的新指纹'}]
assert.equal((await (await push(sameUrl)).json()).duplicates,1)
assert.equal(sql.prepare('SELECT count(*) num FROM posts').get().num,2)
const stale=structuredClone(example)
stale.items=[{...stale.items[0],sourceId:'stale-note',keyword:'石头科技',publishedAt:'2020-01-01T01:00:00.000Z',url:'https://www.xiaohongshu.com/explore/stale-note'}]
let staleResult=await (await push(stale)).json()
assert.equal(staleResult.inserted,0)
assert.equal(staleResult.rejected,1)
first.items[1].sourceId='other'
first.items[1].parentId='absent'
assert.equal((await (await push(first)).json()).results[1].status,'invalid')
sql.exec('UPDATE devices SET active=0')
assert.equal((await push(example)).status,401)
for(let [text,model,issue,mood] of [['G20S Ultra 基站漏水','G20S Ultra','基站漏水',2],['p20pro 避障失灵','P20 Pro','避障',2],['A20 洗地机没有异味','A20','异味',0],['G20S 发生断连','G20S','App 断连',2]]){
 const p=clean({text,title:''});assert.deepEqual([p.model,p.issue,p.mood],[model,issue,mood])
}
assert.deepEqual((p=>[p.model,p.issue,p.mood])(clean({text:'石头P30 Pro会刮地板，到椅子腿那里不会爬坡',title:'家电进场'})),['P30 Pro','表面刮伤',2])
console.log('PASS authentication, heartbeat, alert types, deduplication, comments, disabled device, model and issue detection')
