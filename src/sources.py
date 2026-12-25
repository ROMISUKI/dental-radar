import gzip
import io
import json
import re
import ssl
import time
from datetime import date
from email.utils import parsedate_to_datetime
from http.client import IncompleteRead, RemoteDisconnected
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from lxml import etree, html

from common import BASE, TZ, clean, day


PK = 'https://ss.bjmu.edu.cn/Html/News/Columns/'
HX = 'https://hxkq.org/Html/News/Columns/'
WH = 'https://www.whuss.com/category/'
SH = 'https://www.zfcg.sh.gov.cn/site/search?k=%E7%AC%AC%E4%B9%9D%E4%BA%BA%E6%B0%91%E5%8C%BB%E9%99%A2&type=0'
CN = 'https://www.cninfo.com.cn/new/commonUrl/pageOfSearch?url=disclosure/list/search'
COMPANIES = {'600763': '通策医疗', '002690': '美亚光电', '301580': '爱迪特'}

SOURCES = {
    'haodeya-all': ('好的牙', '行业资讯', 'https://www.dentalgoodnews.cn/h-col-111.html'),
    'cndent-rss': ('中华口腔医学会', '学会动态', 'https://www.cndent.com/feed/'),
    'pkuss-news': ('北大口腔', '医院新闻', PK+'35/Index.html'),
    'pkuss-tender': ('北大口腔', '招标采购', PK+'38/Index.html'),
    'pkuss-research': ('北大口腔', '科研动态', PK+'99/Index.html'),
    'hxkq-procurement': ('华西口腔', '信息公开', HX+'410/1.html'),
    'hxkq-notice': ('华西口腔', '通知公告', HX+'150/1.html'),
    'hxkq-news': ('华西口腔', '医院新闻', HX+'149/Index.html'),
    'hxkq-research': ('华西口腔', '科研动态', HX+'145/Index.html'),
    'whuss-tender': ('武大口腔', '招标公告', WH+'15'),
    'whuss-news': ('武大口腔', '医院新闻', WH+'13'),
    'whuss-research': ('武大口腔', '科研动态', WH+'21'),
    'tongji-dental-notice': ('同济口腔', '本院公告', 'https://kouqiang.tongji.edu.cn/yydt/bygg.htm'),
    'ccgp': ('中国政府采购网', '全国 · 口腔', 'https://search.ccgp.gov.cn/bxsearch'),
    'sh9': ('上海九院', '上海市政府采购网', SH),
    'angel': ('时代天使', '新闻与事件', 'https://ir.angelalign.com/cn/latest-news-events/'),
    'shining': ('先临三维', '齿科应用', 'https://www.shining3d.cn/chike/news/'),
    'shining-events': ('先临三维', '院企合作与齿科活动', 'https://www.shining3d.cn/chike/huodong/1'),
    **{'cn-'+code: (name, '巨潮资讯 · 公司公告', CN) for code, name in COMPANIES.items()}
}
HOSTS = {urlsplit(s[2]).hostname for s in SOURCES.values()} | {
    'www.ccgp.gov.cn', 'static.cninfo.com.cn', 'mp.weixin.qq.com', 'www.hxkq.org'
}


def allowed(url):
    u = urlsplit(url)
    return u.scheme == 'https' and u.netloc in HOSTS and not re.search(r'[\s\\<>"]', url)


class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl):
            raise ValueError('unexpected redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, form=None):
    if not allowed(url):
        raise ValueError('unexpected source')
    req = Request(url, urlencode(form).encode() if form else None, headers={
        'User-Agent': f'Mozilla/5.0 (compatible; DentalRadar/1.0; +{BASE})',
        **({'Referer': CN} if form else {})})
    limit = 8 * 1024 * 1024
    for attempt in range(4):
        delay = 15
        try:
            with build_opener(SafeRedirect).open(req, timeout=20) as res:
                data = res.read(limit+1)
                if data.startswith(b'\x1f\x8b'):
                    data = gzip.GzipFile(fileobj=io.BytesIO(data)).read(limit+1)
                if not data or len(data) > limit:
                    raise ValueError('empty or oversized response')
                return data
        except HTTPError as e:
            if e.code not in (408, 425, 429, 500, 502, 503, 504) or attempt == 3:
                raise
            retry = e.headers.get('Retry-After')
            if retry:
                delay = max(delay, int(retry) if retry.isdigit() else parsedate_to_datetime(retry).timestamp()-time.time())
        except (URLError, TimeoutError, ConnectionError, IncompleteRead, RemoteDisconnected) as e:
            if attempt == 3 or isinstance(getattr(e, 'reason', None), ssl.SSLCertVerificationError):
                raise
        time.sleep(delay)


def page(url):
    doc = html.fromstring(fetch(url), parser=html.HTMLParser(encoding='utf-8', no_network=True))
    for el in doc.xpath('//script|//style|//noscript'):
        el.drop_tree()
    return doc


def text(el):
    return clean(' '.join(el.itertext()))


def field(el, name):
    return ' '.join(text(a) for a in el.find_class(name))


def date_in(raw):
    m = re.search(r'(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})', raw)
    if m:
        return date(*map(int, m.groups())).isoformat()
    return ''


def listing(key):
    url = SOURCES[key][2]
    if key=='angel':
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='chrome')
            try:
                w = browser.new_page()
                w.goto(url,wait_until='domcontentloaded')
                w.locator('.news-item__title').first.wait_for(timeout=25000)
                for el in w.locator('.news-item').all():
                    link = el.locator('a.news-item__title')
                    title = clean(link.inner_text())
                    stamp = clean(el.locator('.news-item__date').inner_text())
                    brief = clean(el.inner_text()).replace(title,'').replace(stamp,'')
                    yield link.evaluate('e=>e.href'),title,date_in(stamp),brief
            finally:
                browser.close()
        return
    if key == 'cndent-rss':
        feed = etree.fromstring(fetch(url), etree.XMLParser(resolve_entities=False, no_network=True))
        for el in feed.iter('item'):
            stamp = parsedate_to_datetime(el.findtext('pubDate')).astimezone(TZ).date().isoformat()
            raw = el.findtext('{http://purl.org/rss/1.0/modules/content/}encoded') or el.findtext('description') or ''
            yield el.findtext('link'), clean(el.findtext('title')), stamp, text(html.fromstring('<div>'+raw+'</div>'))
        return
    doc = page(url)
    if key.startswith('shining'):
        for el in doc.find_class('news_inner'):
            a = el.find_class('tit')[0]
            yield urljoin(url,a.get('href')),text(a),date_in(field(el,'time')),field(el,'desc')
        return
    if key == 'haodeya-all':
        for el in doc.find_class('m_news_content'):
            a = el.find_class('article_title')[0]
            yield urljoin(url, a.get('href')), text(a), date_in(field(el,'normal_time')), field(el,'news_summary')
        return
    if key.startswith('whuss'):
        for el in doc.find_class('content')[0].xpath('.//dl/dt[a/h4]'):
            yield urljoin(url, el.find('a').get('href')), text(el.find('a/h4')), date_in(field(el,'updated')), ''
        return
    if key.startswith('tongji'):
        for el in doc.xpath('//tr[starts-with(@id,"line_")][td/a[contains(@href,"info/1018/")]]'):
            a = el.find('td/a')
            yield urljoin(url, a.get('href')), clean(a.get('title') or text(a)), date_in(text(el[-1])), ''
        return
    # The nav also contains article lists, including patient guides and old news.
    section = doc.find_class('article_right')[0]
    lists = section.find_class('article_list' if key == 'pkuss-news' else 'column_list')
    for ul in lists:
        for el in ul.xpath('./li[a]'):
            a = el.find('a')
            href = urljoin(url, a.get('href'))
            title = clean(a.get('title') or text(a))
            if urlsplit(href).hostname == urlsplit(url).hostname and '/Html/News/Articles/' in href:
                yield href, title, date_in(field(el,'date')), ''
            elif key == 'pkuss-news' and re.fullmatch(r'https://mp.weixin.qq.com/s/[\w-]+', href.split('?')[0]):
                # Only a month/day on this list: do not assign an invented year.
                yield href.split('?')[0], title, '', ''


def government(issues):
    url = SOURCES['ccgp'][2]
    stamps = [day(-7).replace('-', ':'), day().replace('-', ':')]
    seen = set()
    for n in range(1, 6):
        if n > 1:
            time.sleep(15)
        q = dict(searchtype=1, page_index=n, bidSort=0, buyerName='', projectId='', pinMu=0,
                 bidType=0, dbselect='bidx', kw='口腔', start_time=stamps[0], end_time=stamps[1],
                 timeType=3, displayZone='', zoneId='', pppStatus=0, agentName='')
        doc = page(url+'?'+urlencode(q))
        groups = doc.find_class('vT-srch-result-list')
        if not groups:
            issues.append([url,'关键词检索不可用，改查公开公告栏：'+clean(doc.findtext('.//title'))])
            for level in ('zygg','dfgg'):
                for section in ('gkzb','zbgg','cjgg','gzgg'):
                    index = f'https://www.ccgp.gov.cn/cggg/{level}/{section}/'
                    time.sleep(1.5)
                    try:
                        rows = page(index).find_class('c_list_bid')[0]
                    except (OSError,ValueError,IndexError) as exc:
                        issues.append([index,str(exc)[:120]])
                        continue
                    for el in rows.xpath('./li[a]'):
                        if re.search('口腔|牙科|齿科|牙椅',text(el)):
                            a = el.find('a')
                            yield urljoin(index,a.get('href')), clean(a.get('title') or text(a)), date_in(el.findtext('em')), ''
            return
        items = groups[0].xpath('./li[a]')
        for el in items:
            a = el.find('a')
            link = urljoin(url, a.get('href')).replace('http://www.ccgp.gov.cn/', 'https://www.ccgp.gov.cn/')
            if link in seen or not allowed(link):
                continue
            seen.add(link)
            label = text(el.find('span'))
            if (stamp := date_in(label)) < day(-2):
                return
            buyer = re.search('采购人：([^|]+)', label)
            yield link, clean(a.text_content()), stamp, (clean(buyer[0])+' ' if buyer else '')+clean(el.findtext('p'))
        if len(items) < 20:
            break


def filings(key):
    code = key[3:]
    name = COMPANIES[code]
    raw = fetch('https://www.cninfo.com.cn/new/hisAnnouncement/query',
                dict(pageNum=1, pageSize=50, column='sse' if code.startswith('6') else 'szse',
                     tabName='fulltext', stock='', searchkey=name, seDate=f'{day(-50)}~{day()}'))
    data = json.loads(raw)
    if 'totalRecordNum' not in data:
        raise ValueError('missing disclosure response')
    for entry in data['announcements'] or []:
        path = entry.get('adjunctUrl', '')
        if entry['secCode'] != code or not re.fullmatch(r'finalpage/20[\d-]+/\d+\.pdf', path, re.I):
            continue
        title = clean(re.sub('</?em>', '', entry['announcementTitle']))
        yield 'https://static.cninfo.com.cn/'+path, title if name in title else name+'：'+title, date_in(path), ''


def detail(key, url):
    if key.startswith('cn-'):
        import pymupdf
        with pymupdf.open(stream=fetch(url), filetype='pdf') as doc:
            return '', clean(' '.join(doc[i].get_text() for i in range(min(2,len(doc))))), ''
    z = page(url)
    if key.startswith(('hxkq-', 'pkuss-')):
        return date_in(field(z,'sub_tit')), field(z,'article_cont'), field(z,'article_title')
    cls = ('col-news-body' if key.startswith('shining') else 'vF_detail_content' if key == 'ccgp' else 'v_news_content' if key.startswith('tongji')
           else 'richContent' if key == 'haodeya-all' else 'entry-content' if key == 'cndent-rss' else 'content')
    return '', field(z, cls), ''
