"""在本地通过 ADB 上报授权导出，设备端文件由数据提供方写入，成功后仍保留。"""
import argparse,os,subprocess,time,json,urllib.request,urllib.error,urllib.parse
cli=argparse.ArgumentParser(description='读取授权导出 JSON 并上报。远程站点使用 HTTPS；本机部署允许回环地址 HTTP。')
cli.add_argument('--config',help='本地 JSON 配置文件；命令行参数可覆盖其中对应项')
cli.add_argument('--device',help='控制台设备 ID')
cli.add_argument('--serial',help='adb devices 中已授权的设备序列号')
cli.add_argument('--adb',help='adb 可执行文件路径；未填写时使用 ADB_PATH 或 PATH 中的 adb')
cli.add_argument('--file',default='/sdcard/Download/stone.json')
cli.add_argument('--once',action='store_true')
a=cli.parse_args()
if a.config:
    with open(a.config,encoding='utf-8') as f:cfg=json.load(f)
    a.device=a.device or cfg.get('deviceId')
    a.serial=a.serial or cfg.get('adbSerial')
    a.adb=a.adb or cfg.get('adbPath')
    a.file=cfg.get('phoneFile') or a.file
    os.environ.setdefault('STONE_URL',cfg.get('stoneUrl',''))
    os.environ.setdefault('DEVICE_KEY',cfg.get('deviceKey',''))
if not a.device or not a.serial:cli.error('缺少设备 ID 或 ADB 序列号')
url=os.environ['STONE_URL'].rstrip('/')+'/api/public/ingest'
parsed=urllib.parse.urlparse(url)
if parsed.scheme!='https' and not (parsed.scheme=='http' and parsed.hostname in {'127.0.0.1','localhost','::1'}):
    cli.error('远程地址需要 HTTPS；HTTP 仅允许本机回环地址')
headers={'X-API-Key':os.environ['DEVICE_KEY'],'Content-Type':'application/json'}
if os.environ.get('SITE_TOKEN'):
    headers['OAI-Sites-Authorization']='Bearer '+os.environ['SITE_TOKEN']
def send(items):
    body=json.dumps({'deviceId':a.device,'task':'USB 授权导出','items':items},ensure_ascii=False).encode()
    with urllib.request.urlopen(urllib.request.Request(url,data=body,headers=headers),timeout=25) as res:
        x=json.load(res)
        print('新增',x['inserted'],'重复',x['duplicates'])
        return x['intervalSeconds']
def adb(*args):
    executable=a.adb or os.environ.get('ADB_PATH') or 'adb'
    return subprocess.check_output([executable,'-s',a.serial,*args],timeout=30)
delay=60
import re
if not re.fullmatch(r'/[a-zA-Z0-9_./-]+',a.file):cli.error('路径仅支持字母数字及 _./-')
while True:
    try:
        if adb('get-state').strip()!=b'device':raise RuntimeError('设备离线')
        delay=send([])
        items=json.loads(adb('exec-out','cat',a.file))
        if not isinstance(items,list):raise ValueError('导出文件必须是数组')
        for n in range(0,len(items),10):delay=send(items[n:n+10])
    except urllib.error.HTTPError as e:
        print('上报失败',e.code,e.read(250).decode(errors='replace'))
        if a.once:raise SystemExit(1)
    except Exception as e:
        print('请检查授权、设备连接与导出文件',e)
        if a.once:raise SystemExit(1)
    if a.once:break
    time.sleep(max(5,delay))
