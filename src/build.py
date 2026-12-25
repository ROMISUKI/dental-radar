"""Project only validated public fields into the static site."""
import re
import unicodedata
from datetime import date, datetime
from email.utils import format_datetime
from xml.etree import ElementTree as ET

from common import BASE, SITE, STATE, TZ, clean, day, digest, excerpt, read, save
from collect import valid_url
from sources import SOURCES, date_in
from score import CACHE, version, WEIGHTS

CONTACT = re.compile(r'@|https?://|www\.|(?<!\d)(?:1[3-9]\d{9}|0\d{2,3}[-— ]\d{7,8})(?!\d)|(?:电话|手机|邮箱|联系人)[：:\s]|[<>]|[\x00-\x08\x0b-\x1f]')


def flat(s):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC',s)).lower()


def verified_window(t, original):
    kind, end, proof = (str(t.get(k,'')) for k in ('kind','until','proof'))
    if kind not in ('领标','报名','响应','调研反馈') or not re.fullmatch(r'20\d\d-\d\d-\d\d( \d\d:\d\d)?',end):
        return {}
    check = flat(proof)
    if len(check)<8 or check not in flat(original) or re.search('公示期|异议|质疑|合同履行|咨询时间', check):
        return {}
    try:
        stamp = datetime.fromisoformat(end)
        dates = [date_in(match) for match in re.findall(r'20\d\d[年./-]\d{1,2}[月./-]\d{1,2}', check)]
    except ValueError:
        return {}
    if not dates or end[:10]!=dates[-1]:
        return {}
    if len(end)>10:
        hrs, mins = stamp.hour, stamp.minute
        if not re.search(fr'(?<!\d)0?{hrs}(?:[:时点])0?{mins}(?!\d)',check):
            end = end[:10]
    data = dict(until=end,kind=kind)
    if t.get('start') in dates and t['start'] <= end[:10]:
        data['start'] = t['start']
    return data


def tender(row,t):
    raw = row['title']+' '+excerpt(row)
    source = flat(raw)
    stage = t['stage']
    # Cancelled, adjudicated and single-source notices must not open a sign-up.
    for pattern, label in [('废标|流标|终止|失败|取消采购','终止'), ('更正|变更|延期|澄清','变更'),
            ('合同公告|合同公示','合同'),('中标候选|成交候选','候选'),
            ('成交公告|中标公告|采购结果|成交结果|招标结果|中标.*结果|中选公告','成交'),
            ('单一来源','单一来源'), ('采购意向','意向'),('调研|需求信息','调研')]:
        if re.search(pattern,row['title']):
            stage = label
            break
    result = dict(stage=stage)
    if stage=='合同' and (ref:=re.search(r'合同编号[：:]\s*([\w-]{5,50})',raw)):
        if re.search(r'\d',ref[1]) and not CONTACT.search(ref[1]):
            result['contract'] = ref[1]
    for k, limit in [('buyer',75),('project',90),('code',60),('budget',50),('winner',100),('amount',50),('requirement',85)]:
        value = t.get(k)
        if not isinstance(value,str) or not 1<len(value.strip())<=limit or CONTACT.search(value):
            continue
        if k!='project' and flat(value) not in source:
            continue
        if k=='code' and (len(flat(value))<5 or not re.search(r'\d',value)):
            continue
        if k in ('amount','budget') and not re.search(r'元|万|亿|￥|¥',value):
            continue
        if k in ('amount','winner') and stage not in ('成交','合同'):
            continue
        result[k] = clean(value)
    if stage=='合同' and row.get('source')=='sh9':
        contract = unicodedata.normalize('NFKC',row['body'])
        companies = re.findall(r'供应商\(乙方\):\s*([\u4e00-\u9fffA-Za-z0-9()·-]{2,70}公司)(?=\s|$)',contract)
        prices = re.findall(r'合同金额\(元\):\s*([\d,]+(?:\.\d{1,2})?)(?=\s|$)',contract)
        if len(companies)==1 and not CONTACT.search(companies[0]):
            result['winner'] = companies[0]
        if len(prices)==1:
            result['amount'] = prices[0]+'元'
    if stage in ('调研','采购','征集'):
        result.update(verified_window(t,raw))
        if result.get('until','')[:10] < row['date']:
            for k in ('until','start','kind'):
                result.pop(k,None)
    return result


def link_projects(items):
    hospitals = {'北大口腔':'北京大学口腔医院','华西口腔':'四川大学华西口腔医院',
        '同济口腔':'上海市同济口腔医院','武大口腔':'武汉大学口腔医院','上海九院':'上海交通大学医学院附属第九人民医院'}
    groups, names = {}, {}
    for item in items:
        t = item.get('tender')
        if not t or not item['date']:
            continue
        owner = hospitals.get(SOURCES[item['source']][0],t.get('buyer',''))
        if not owner:
            continue
        code = flat(t.get('code',''))
        name = flat(t.get('project','')).replace(flat(owner),'').strip('“”《》"')
        name = re.sub(r'(?:采购|项目|一批|\d+(?:台|套|件|项|批))+$', '',name)
        name = re.sub('^医用','',name)
        if code:
            groups.setdefault((owner,'编号',code),[]).append(item)
        if len(name)>=4 and not re.search('小额|批量设备|委托招标|等|一批',name):
            names.setdefault((owner,'同名',name),[]).append(item)
    # A notice without a code may join only one unambiguous, short-lived project.
    for key,rows in names.items():
        if len(rows)<2 or all(x['tender'].get('code') for x in rows):
            continue
        codes = {flat(x['tender']['code']) for x in rows if x['tender'].get('code')}
        if len(codes)>1 or len({x['tender']['stage'] for x in rows})!=len(rows):
            continue
        coded = groups.get((key[0],'编号',next(iter(codes),'')),[])
        if any(x not in rows for x in coded):
            continue
        if (date.fromisoformat(max(x['date'] for x in rows))-date.fromisoformat(min(x['date'] for x in rows))).days>90:
            continue
        groups[key] = rows
    for key, notices in groups.items():
        if len(notices)<2:
            continue
        notices.sort(key=lambda x:x['date'])
        for item in notices:
            item.update(chain=[x['id'] for x in notices],match=key[1])
            later = [x for x in notices if x['date']>item['date'] and
                     x['tender']['stage'] in ('成交','终止','合同','候选','变更')]
            if later:
                item['next'] = later[-1]['id']


def link_labs(items,archive):
    """Cross-reference named joint labs, without inferring who built a product."""
    reports = [(x,flat(archive[x['id']]['body'])) for x in items
               if not x.get('tender') and x['date'] and '实验室' in archive[x['id']]['body']]
    labs = {name for _,text in reports for name in
            re.findall(r'[“「《"]([\u4e00-\u9fffa-z0-9·-]{8,40}联合(?:研究)?实验室)[”」》"]',text)}
    for name in sorted(labs):
        peers = [x for x,text in reports if name in text]
        for x in peers:
            for y in peers:
                if x['source']==y['source'] or abs((date.fromisoformat(x['date'])-date.fromisoformat(y['date'])).days)>14:
                    continue
                refs = x.setdefault('reports',[])
                if y['id'] not in refs:
                    refs.append(y['id'])


def project(archive, cache):
    items, pending, seen, originals = [], 0, {}, {}
    for uid, row in archive.items():
        s = cache.get(uid,{})
        if s.get('version') != version(row):
            pending += 1
            continue
        if s['category']=='排除':
            continue
        url, key = row['url'],row['source']
        if not valid_url(key,url) or uid!=digest(url):
            raise ValueError('unexpected URL')
        if row['date'] and row['date'] < day(-366):
            continue
        if CONTACT.search(row['title']+s['brief']+''.join(s['tags'])):
            raise ValueError('unsafe public field '+uid)
        if sum(n*w for n,w in zip(s['axes'],WEIGHTS[s['category']]))!=s['score']:
            raise ValueError('rating mismatch')
        item = dict(id=uid,source=key,url=url,title=row['title'],date=row['date'],first=row['first'],
                    category=s['category'],score=s['score'],axes=s['axes'],tags=s['tags'],brief=s['brief'])
        if row.get('related') and valid_url('ccgp',row['related']):
            item['related'] = row['related']
        if not row['body']:
            item['titleOnly']=True
        if s['tender']:
            item['tender'] = tender(row,s['tender'])
        # Identical title alone is not evidence: some hospitals reuse generic titles.
        body = re.sub(r'浏览次数[：:]?\s*\d+', '', row['body'])
        fingerprint = (SOURCES[key][0],row['date'],flat(row['title']),digest(flat(body)))
        original = item.get('related',url)
        duplicate = originals.get(original) or seen.get(fingerprint)
        if duplicate:
            if url!=duplicate.get('related'):
                duplicate.setdefault('mirrors',[]).append(url)
            continue
        originals[original] = item
        seen[fingerprint] = item
        items.append(item)
    items.sort(key=lambda x:(x['date'],x['score']),reverse=True)
    link_projects(items)
    link_labs(items,archive)
    return items,pending


def rss(items):
    root = ET.Element('rss',version='2.0')
    channel = ET.SubElement(root,'channel')
    ET.SubElement(channel,'title').text = '口腔雷达'
    ET.SubElement(channel,'link').text = BASE
    ET.SubElement(channel,'description').text = '国内口腔行业动态与医院采购'
    for x in items[:60]:
        if not x['date']:
            continue
        item = ET.SubElement(channel,'item')
        ET.SubElement(item,'title').text = x['title']
        ET.SubElement(item,'link').text = x['url']
        ET.SubElement(item,'guid').text = BASE+'#item/'+x['id']
        ET.SubElement(item,'category').text = x['category']
        ET.SubElement(item,'description').text = x['brief']
        ET.SubElement(item,'pubDate').text = format_datetime(datetime.fromisoformat(x['date']).replace(tzinfo=TZ))
    return ET.tostring(root,encoding='unicode')+'\n'


def build():
    archive, cache, history = read(STATE/'articles.json'),read(CACHE,{}),read(STATE/'sources.json',{})
    items,pending = project(archive,cache)
    if not items:
        raise RuntimeError('No verified rows to publish')
    sources = {}
    for key,(name,column,url) in SOURCES.items():
        h = history.get(key,{})
        state = '异常' if not h.get('ok') else '部分' if h['failures'] else '正常'
        sources[key] = dict(name=name,column=column,url=url,status=state,last=h.get('lastGood'))
    data = dict(updated=max(h['checked'] for h in history.values()),pending=pending,
                sources=sources,weights=WEIGHTS,items=items)
    save(SITE/'data.json',data)
    save(SITE/'feed.xml',rss(items))
    print('Published fields:',len(items),'items;',pending,'pending')


if __name__=='__main__':
    build()
