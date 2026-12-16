import {env,waitUntil} from 'cloudflare:workers'
import {ingest,fail} from '@/lib/gateway'
export async function POST(req){
 try{return await ingest(req,env.DB,env,promise=>waitUntil(promise))}catch(e){return e instanceof SyntaxError?fail('JSON 格式错误'):fail('上报失败，请重试',500)}
}
