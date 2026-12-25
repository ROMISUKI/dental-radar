"""Unattended local edition. Push only the two generated public files."""
import contextlib
import json
import os
import subprocess
import time
import traceback
from xml.etree import ElementTree as ET

from common import ROOT, SITE, STATE, day, now, read, save
from collect import collect, valid_url
from score import score
from build import build

REMOTE = 'https://github.com/ROMISUKI/dental-radar.git'
PUBLIC = ['docs/data.json','docs/feed.xml']
JOURNAL = STATE/'release.json'


def git(*args):
    run = subprocess.run(['git',*args],cwd=ROOT,env={**os.environ,'GIT_TERMINAL_PROMPT':'0'},
                         capture_output=True,timeout=100)
    if run.returncode:
        raise RuntimeError(run.stderr.decode('utf-8','replace')[:400])
    return run.stdout.decode('utf-8').strip()


def remote():
    return git('ls-remote','--exit-code','origin','refs/heads/main').split()[0]


def deliver(parent, target):
    for attempt in range(4):
        try:
            tip = remote()
            if tip == target:
                return
            if tip != parent:
                raise ValueError('Remote changed, reconcile manually')
            git('push','origin',target+':refs/heads/main')
            if remote()!=target:
                raise ValueError('Remote commit could not be confirmed')
            return
        except (RuntimeError,subprocess.TimeoutExpired) as exc:
            if attempt==3 or any(k in str(exc).lower() for k in
                 ['403','401','denied','non-fast-forward','authentication','certificate']):
                raise
            print('Git transport error; verifying tip before retry:',exc,flush=True)
            time.sleep(15)


def verify():
    data = read(SITE/'data.json')
    ids = {row['id'] for row in data['items']}
    if not ids or len(ids)!=len(data['items']):
        raise ValueError('Missing or duplicate public data')
    for row in data['items']:
        if (not valid_url(row['source'],row['url']) or set(row.get('chain',[]))-ids
                or set(row.get('reports',[]))-ids or 'next' in row and row['next'] not in ids
                or row.keys() & {'body','receipt','error','session','prompt','credentials'}
                or 'proof' in row.get('tender',{})
                or not 0<=row['score']<=100):
            raise ValueError('Invalid public record')
    if not ET.parse(SITE/'feed.xml').findall('channel/item'):
        raise ValueError('Empty RSS')
    return data


def publish():
    data = verify()
    tip = git('rev-parse','HEAD')
    if git('diff','--cached','--name-only') or git('diff','--name-only','--','.',*[':!'+p for p in PUBLIC]):
        raise RuntimeError('Local edits present')
    if not git('diff','--name-only','--',*PUBLIC):
        if remote()!=tip:
            raise RuntimeError('No local change, but remote differs')
        return tip
    previous = json.loads(git('show','HEAD:docs/data.json'))
    if len(data['items']) < len(previous['items'])*0.8:
        raise ValueError('Unexpected archive shrinkage')
    git('add','--',*PUBLIC)
    git('commit','-m','更新口腔动态 '+day(),'--',*PUBLIC)
    target = git('rev-parse','HEAD')
    save(JOURNAL,dict(status='pending',parent=tip,target=target))
    deliver(tip,target)
    return target


def daily():
    if (git('branch','--show-current')!='main' or git('remote','get-url','--push','origin')!=REMOTE
            or git('status','--porcelain')):
        raise RuntimeError('Expected clean original checkout on main')
    last = read(JOURNAL,{})
    if last.get('status')=='pending':
        if git('rev-parse','HEAD')!=last['target']:
            raise RuntimeError('Unconfirmed previous push; review local changes')
        deliver(last['parent'],last['target'])
        save(JOURNAL,dict(status='pushed',target=last['target']))
    if not all(read(STATE/name) for name in ('articles.json','scores.json','session.json')):
        raise RuntimeError('Missing local archive, cache or dedicated session')
    collect()
    issue = None
    try:
        score()
    except Exception as exc:
        traceback.print_exc()
        issue = type(exc).__name__
    build()
    target = publish()
    info = dict(status='pushed',target=target,finished=now().isoformat(),scoreIssue=issue,
                pending=read(SITE/'data.json')['pending'])
    save(JOURNAL,info)
    print(info)
    if issue:
        raise RuntimeError('Verified entries published; pending scoring requires attention')


def main():
    import msvcrt
    STATE.mkdir(exist_ok=True)
    with (STATE/'daily.lock').open('a+b') as lock:
        lock.seek(0)
        msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        logs = STATE/'logs'
        logs.mkdir(exist_ok=True)
        with (logs/(day()+'.log')).open('a',encoding='utf-8',buffering=1) as log:
            with contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
                print(now().isoformat(),'start')
                try:
                    daily()
                except Exception:
                    traceback.print_exc()
                    raise
    print(read(JOURNAL))


if __name__=='__main__':
    main()
