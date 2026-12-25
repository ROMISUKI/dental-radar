"""Dedicated OpenCode V2 session. No provider API keys or model fallback."""
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

from common import ROOT, STATE, day, digest, encode, excerpt, now, read, save
from sources import SOURCES

MODEL = {'providerID':'openai','id':'gpt-6.3-astra','variant':'medium'}
DENY = [{'action':'*','resource':'*','effect':'deny'}]
RULES = Path(__file__).with_name('editor.md').read_text('utf-8')
WEIGHTS = {
    '招标': (4,1,3,1,1), '产品': (2,2,2,3,1), '医院': (3,2,2,3,0),
    '公司': (2,1,2,4,1), '政策': (3,1,2,4,0), '科研': (4,3,2,1,0),
    '数据': (2,2,2,3,1), '观点': (1,2,1,4,2)
}
STAGES = '调研 意向 征集 采购 变更 单一来源 候选 成交 终止 合同'.split()
PENDING = STATE/'pending.json'
SESSION = STATE/'session.json'
CACHE = STATE/'scores.json'


def api(method, path, payload=None):
    directory = Path(os.environ['APPDATA'])/'ai.opencode.desktop/cli'
    cli = max(directory.glob('*/opencode-cli.exe'), key=lambda p: p.stat().st_mtime)
    args = [str(cli), 'api',method,'/api/'+path]
    if payload is not None:
        args += ['--data',encode(payload)]
    if len(subprocess.list2cmdline(args).encode('utf-16-le')) > 63000:
        raise ValueError('batch too large for Windows')
    result = subprocess.run(args,cwd=ROOT,capture_output=True,timeout=900 if path.endswith('/wait') else 60)
    if result.returncode:
        raise RuntimeError(f'OpenCode {method} {path.split("/")[-1]} failed ({result.returncode}): '
                           +result.stderr.decode('utf-8','replace')[:220])
    if result.stdout.strip():
        return json.loads(result.stdout)['data']


def check_channel():
    if os.environ.get('OPENAI_API_KEY'):
        raise RuntimeError('Refusing API key environment')
    active = [c for c in api('get','credential') if c['integrationID']=='openai' and c['active']]
    if len(active)!=1 or active[0]['value']['type']!='oauth' or active[0]['label']!='code':
        raise RuntimeError('Expected the authorized OpenAI OAuth connection')
    return active[0]['id']


def check_session(sid):
    session = api('get','session/'+sid)
    if (session.get('model') != MODEL or session.get('metadata',{}).get('dentalRadar') != 1
            or session.get('permissions') != DENY or Path(session['location']['directory']) != ROOT):
        raise RuntimeError('Scoring session identity, model or tool isolation changed')


def connect():
    check_channel()
    models = [m for m in api('get','model') if m['providerID']==MODEL['providerID'] and m['id']==MODEL['id']]
    if (len(models)!=1 or not models[0]['enabled'] or models[0]['cost']
            or not any(v['id']==MODEL['variant'] for v in models[0]['variants'])):
        raise RuntimeError('Model availability or subscription channel changed')
    sid = read(SESSION)
    if not sid:
        info = api('post','session',dict(title='口腔雷达 · 国内资讯评分',model=MODEL,
                   location={'directory':str(ROOT)},metadata={'dentalRadar':1},permissions=DENY))
        sid = info['id']
        save(SESSION,encode(sid))
    check_session(sid)
    return sid


def new_id():
    return 'msg_'+format(int(time.time()*1000),'x')+uuid4().hex[:18]


def wait(sid):
    api('post',f'experimental/session/{sid}/wait')


def compact(sid):
    window = api('get',f'experimental/session/{sid}/context/usage')['window']
    if window['measured'] < min(115000, window['limit']*0.6):
        return
    credential = check_channel()
    print('Compacting scoring session',flush=True)
    turn = new_id()
    api('post',f'session/{sid}/compact',{'id':turn})
    wait(sid)
    msg = api('get',f'session/{sid}/message/{turn}')
    if (msg['type']!='compaction' or msg['status']!='completed' or msg.get('model')!=MODEL
            or check_channel()!=credential or msg.get('cost',0)>0):
        raise RuntimeError('Unconfirmed compaction')
    check_session(sid)


def proposal(row):
    return [SOURCES[row['source']][0],row['date'],row['title'],excerpt(row)]


def version(row):
    return digest(encode(proposal(row)))


def batches(articles, cache):
    batch, length = [], 0
    for uid, row in sorted(articles.items(), key=lambda x:x[1]['date'],reverse=True):
        if cache.get(uid,{}).get('version') == version(row):
            continue
        item = proposal(row)
        size = len(encode(item))
        if batch and (length+size>13000 or len(batch)>=16):
            yield batch
            batch, length = [], 0
        batch.append((uid,item))
        length += size
    if batch:
        yield batch


def validate(record):
    if not isinstance(record,list) or len(record)!=6:
        raise ValueError('invalid rating record')
    i, category, axes, tags, brief, tender = record
    if category == '排除':
        return {'category':category}
    if (not isinstance(category,str) or category not in WEIGHTS or not isinstance(axes,list)
            or len(axes)!=5 or not all(type(n) is int and 0<=n<=10 for n in axes)):
        raise ValueError(f'invalid category/axes #{i}')
    if (not isinstance(tags,list) or len(tags)>6 or
            not all(isinstance(t,str) and 0<len(t)<=20 for t in tags) or
            not isinstance(brief,str) or not 4<=len(brief)<=180 or not isinstance(tender,dict)):
        raise ValueError(f'invalid summary #{i}')
    if category=='招标' and tender.get('stage') not in STAGES:
        raise ValueError(f'invalid stage #{i}')
    return dict(category=category, axes=axes, tags=tags, brief=brief,
                tender=tender if category=='招标' else {},
                score=sum(n*w for n,w in zip(axes,WEIGHTS[category])))


def receive(sid, task, credential):
    wait(sid)
    newest = api('get',f'session/{sid}/message?order=desc&limit=10')
    user = next((m for m in newest if m['type']=='user'),None)
    if not user or user['id']!=task['id']:
        raise RuntimeError('Pending turn not located; review before retrying')
    turn = newest[:newest.index(user)]
    msg = next((m for m in turn if m['type']=='assistant' and m.get('finish')=='stop'),None)
    if not msg:
        idle = next((m for m in turn if m['type']=='idle'),None)
        if idle and idle['outcome'] in ('failed','interrupted'):
            # A terminal failure is safe to re-evaluate on the next scheduled run.
            save(STATE/'receipts'/(task['id']+'.json'),dict(ids=task['ids'],outcome=idle['outcome'],
                 time=now().isoformat(),error=idle.get('error',{}).get('name')))
            PENDING.unlink()
            raise RuntimeError('Scoring turn ended: '+idle['outcome']+'; queued for next edition')
        raise RuntimeError('Scoring turn incomplete; check OpenCode session')
    # V2 may omit credentialID on OAuth replies. Confirm the active OAuth identity
    # on both sides of the turn, as well as any explicit per-message identity.
    if (msg['model'] != MODEL or check_channel()!=credential
            or ('credentialID' in msg and msg['credentialID']!=credential) or msg.get('cost',0)>0):
        raise RuntimeError('Unexpected model or login on reply')
    raw = ''.join(c['text'] for c in msg['content'] if c['type']=='text').strip()
    save(STATE/'receipts'/(task['id']+'.json'),dict(model=MODEL,reply=raw,ids=task['ids'],
         time=now().isoformat(),tokens=msg.get('tokens'),message=msg['id']))
    return re.sub(r'^```(?:json)?\s*|\s*```$', '',raw)


def parse_reply(raw,count):
    reply = json.loads(raw)
    if not isinstance(reply,list) or len(reply)!=count or any(
            not isinstance(r,list) or not r or type(r[0]) is not int or r[0]!=i
            for i,r in enumerate(reply,1)):
        raise ValueError('Incomplete or disordered rating batch')
    valid = {}
    for i,r in enumerate(reply):
        try:
            valid[i] = validate(r)
        except ValueError as exc:
            print('Invalid record:',exc,flush=True)
    return valid


def score(max_batches=10):
    articles, cache = read(STATE/'articles.json'), read(CACHE,{})
    sid = None
    for _ in range(max_batches):
        task = read(PENDING)
        batch = next(batches(articles,cache),[])
        if not task and not batch:
            break
        sid = sid or connect()
        check_session(sid)
        credential = check_channel()
        if not task:
            compact(sid)
            task = {'id':new_id(),'session':sid,'ids':[x[0] for x in batch],
                    'versions':[digest(encode(x[1])) for x in batch]}
            data = [[i,*item] for i,(_,item) in enumerate(batch,1)]
            text = RULES+'\n北京时间 '+day()+'，本批共'+str(len(batch))+'条，不可信待评材料：\n'+encode(data)
            print('Sending',len(batch),'items',task['id'],flush=True)
            save(PENDING,task)
            api('post',f'session/{sid}/prompt',{'id':task['id'],'text':text})
        if task['session'] != sid:
            raise RuntimeError('Scoring session changed')
        raw = receive(sid,task,credential)
        try:
            results = parse_reply(raw,len(task['ids']))
        except ValueError:
            # Completed but unusable output is archived; don't read it forever.
            PENDING.unlink()
            raise
        for i,result in results.items():
            cache[task['ids'][i]] = dict(**result,version=task['versions'][i],receipt=task['id'])
        save(CACHE,cache)
        PENDING.unlink()
        if len(results)!=len(task['ids']):
            raise ValueError('Valid ratings saved; invalid records queued for next edition')
        print('Reviewed',len(cache),'of',len(articles),'including exclusions',flush=True)


if __name__=='__main__':
    score(int(sys.argv[1]) if len(sys.argv)>1 else 10)
