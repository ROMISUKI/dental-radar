"""Read public lists. Keep raw text and fetch history exclusively under .local/."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import re
import sys
import time
from urllib.parse import urljoin, urlsplit

from common import STATE, clean, day, digest, now, read, save
from sources import SOURCES, SH, allowed, date_in, detail, filings, government, listing


def shanghai(archive):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome')
        try:
            w = browser.new_page()
            w.goto(SH, wait_until='domcontentloaded')
            links = w.locator('a.searchResList-content-itemHref')
            links.first.wait_for(timeout=25000)
            article = browser.new_page()
            for el in links.all():
                title = clean(el.locator('.content-itemHref-title').inner_text())
                brief = clean(el.locator('.content-itemHref-content').inner_text())
                stamp = date_in(el.locator('.content-itemHref-time').inner_text())
                href = urljoin(SH,el.get_attribute('href'))
                if not valid_url('sh9',href):
                    continue
                if digest(href) in archive:
                    brief = archive[digest(href)]['body']
                else:
                    article.goto(href,wait_until='domcontentloaded')
                    body = article.frame_locator('iframe').first.locator('body')
                    body.get_by_text(re.compile('发布时间')).first.wait_for(timeout=20000)
                    brief = clean(body.inner_text())
                if re.search('上海交通大学医学院附属第九人民医院|上海九院', title+brief):
                    yield href, title, stamp, brief
        finally:
            browser.close()


def valid_url(key, url):
    if not allowed(url):
        return False
    host = urlsplit(url).hostname
    if key.startswith('cn-'):
        return host == 'static.cninfo.com.cn'
    if key == 'ccgp':
        return host == 'www.ccgp.gov.cn'
    if key == 'pkuss-news' and host == 'mp.weixin.qq.com':
        return bool(re.fullmatch(r'https://mp.weixin.qq.com/s/[\w-]+',url))
    return host == urlsplit(SOURCES[key][2]).hostname


def legacy(rows):
    for item in read(STATE/'legacy.json', []):
        key, url, stamp = item['source'], item['url'], item['date']
        if (key not in SOURCES or key == 'pkuss-research' or not stamp or
                stamp < day(-60) or stamp > day() or not valid_url(key,url)):
            continue
        body = clean(item['body'])
        if '首 页 学院概况' in body[:60] or '网站首页' in body[:30]:
            body = ''
        rows[digest(url)] = {**item, 'body': body, 'first': day(), 'origin': 'legacy'}


def gather(key, archive, again=False):
    fetched, failures, visible = {}, [], 0
    if key == 'ccgp':
        seq = government(failures)
    elif key.startswith('cn-'):
        seq = filings(key)
    elif key == 'sh9':
        seq = shanghai(archive)
    else:
        seq = listing(key)
    try:
        for url, title, stamp, snippet in seq:
            if not valid_url(key,url) or not title:
                continue
            visible += 1
            uid = digest(url)
            old = archive.get(uid,{})
            if uid in fetched:
                continue
            if stamp and (stamp > day() or stamp < day(-180)):
                continue
            if not again and old.get('checked') and old['title'] == title and not old.get('error'):
                if old['checked'] == day() or (old['date'] and old['date'] < day(-10)):
                    continue
            body, issue = snippet, False
            external = url.startswith('https://mp.weixin.qq.com/')
            if key == 'haodeya-all' and old.get('body') and old['title'] == title and old.get('listing')==snippet:
                body = old['body']
            elif key == 'haodeya-all' and len(old.get('body',''))>len(snippet) and not old.get('listing') and old['title']==title:
                body = old['body']
            elif key not in ('sh9','angel') and not external and not (key == 'cndent-rss' and len(snippet)>120):
                try:
                    time.sleep(0.8 if key == 'ccgp' else 0.45)
                    parsed, main, full_title = detail(key,url)
                    stamp = parsed or stamp
                    if main:
                        body = main
                    if full_title and len(full_title) < 220:
                        title = full_title
                    if not body:
                        raise ValueError('正文为空')
                except Exception as exc:
                    failures.append([url, str(exc)[:180]])
                    issue = True
            if stamp and (stamp > day() or stamp < day(-180)):
                continue
            if not stamp and not external and not old.get('date') and key != 'pkuss-research':
                continue
            if len(old.get('body',''))>len(body) and (issue or not body):
                body = old['body']
            fetched[uid] = dict(url=url,source=key,title=title,date=stamp or old.get('date',''),
                                 first=old.get('first',day()),body=clean(body)[:20000],
                                 checked=day(),error=issue)
            if key=='haodeya-all':
                fetched[uid]['listing'] = snippet
        if not visible and not key.startswith('cn-') and key not in ('ccgp','sh9'):
            raise ValueError('栏目没有解析到文章')
        ok = not (key=='ccgp' and len(failures)>=9 and not visible)
    except Exception as exc:
        failures.append([SOURCES[key][2], type(exc).__name__+': '+str(exc)[:180]])
        ok = False
    return fetched, dict(ok=ok,checked=now().isoformat(timespec='seconds'),visible=visible,failures=failures)


def enrich(archive):
    for row in archive.values():
        key,url = row['source'],row['url']
        if not row['body'] and row.get('origin')=='legacy':
            time.sleep(0.55)
            try:
                stamp, main, title = detail(key,url)
                row.update(date=stamp or row['date'],body=clean(main)[:20000],
                           title=title if title and len(title)<220 else row['title'],checked=day())
                row.pop('origin')
            except Exception as e:
                print('Archive detail failed',url,str(e)[:120],flush=True)
        if not key.startswith('hxkq') or row.get('related'):
            continue
        links = set(re.findall(r'https?://www\.ccgp\.gov\.cn/cggg/[\w/]+\.htm',row['body']))
        if len(links)==1:
            related = links.pop().replace('http:','https:')
            time.sleep(1)
            try:
                _, main, _ = detail('ccgp',related)
                if '华西口腔' in main:
                    row['related'] = related
                    row['body'] = clean(main)[:16000]+' '+row['body'][:700]
            except Exception as e:
                print('Linked notice failed',related,str(e)[:120],flush=True)
    save(STATE/'articles.json',archive)


def collect(keys=None):
    history = read(STATE/'sources.json',{})
    archive = read(STATE/'articles.json',{})
    if not archive:
        legacy(archive)
    # Process one list per host at a time. A rate-limited host cannot abort other hosts.
    groups = {}
    for key in keys or SOURCES:
        groups.setdefault(urlsplit(SOURCES[key][2]).hostname,[]).append(key)

    def run(keys):
        results = []
        for key in keys:
            items, health = gather(key,archive)
            print(key, 'ok' if health['ok'] else 'failed', health['visible'], 'seen,',len(items),
                  'updated,',len(health['failures']),'issues',health['failures'][:1],flush=True)
            results.append((key,items,health))
        return results

    with ThreadPoolExecutor(7) as pool:
        jobs = [pool.submit(run, group) for group in groups.values()]
        for job in as_completed(jobs):
            for key, items, health in job.result():
                for uid, item in items.items():
                    old = archive.get(uid,{})
                    if old.get('related') and old['title']==item['title'] and item['body'][:700] in old['body']:
                        item.update(related=old['related'], body=old['body'])
                    archive[uid] = item
                health['lastGood'] = health['checked'] if health['ok'] else history.get(key,{}).get('lastGood')
                history[key] = health
            save(STATE/'articles.json',archive)
            save(STATE/'sources.json',history)
    if not archive or not any(history[k]['ok'] for k in keys or SOURCES):
        raise RuntimeError('No current data. Keeping previous edition.')
    enrich(archive)
    print(len(archive),'stored')


if __name__ == '__main__':
    collect(sys.argv[1:])
