import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / '.local'
SITE = ROOT / 'docs'
BASE = 'https://romisuki.github.io/dental-radar/'
TZ = timezone(timedelta(hours=8))


def now():
    return datetime.now(TZ)


def day(offset=0):
    return (now().date() + timedelta(days=offset)).isoformat()


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()[:20]


def read(path, default=None):
    return json.loads(path.read_text('utf-8')) if path.exists() else default


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def save(path, data):
    path.parent.mkdir(exist_ok=True, parents=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(data if isinstance(data, str) else encode(data), 'utf-8', newline='\n')
    os.replace(tmp, path)


def clean(s):
    return ' '.join((s or '').replace('\u200b', '').split())


def redact(s):
    s = re.sub(r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9.-]+\.\w+|(?<!\d)1[3-9]\d{9}(?!\d)|(?<!\d)0\d{2,3}[-— ]\d{7,8}(?!\d)', ' ', s)
    return clean(re.sub(r'(?:联系电话|联系方式|联系人|联系电话及联系人|联 系 人|咨询电话|联系地址|电子邮箱)[：:\s]+.{1,40}?(?=\s|，|。|；|$)', ' ', s))


def excerpt(row):
    """Keep price/result and deadline clauses even if several pages follow boilerplate."""
    text = redact(row.get('body', ''))
    if len(text) < 1450:
        return text
    spans = [(0, 680)]
    for m in re.finditer(r'获取(?:采购|招标|磋商)文件|报名(?:起止|时间|截止|方式)|截止时间|截止日期|预算金额|中标金额|成交金额|供应商名称|资格要求|成交供应商|报价截止|截至|更正后', text):
        start, end = max(0, m.start()-15), m.end()+128
        if start <= spans[-1][1]:
            spans[-1] = (spans[-1][0], max(spans[-1][1], end))
        else:
            spans.append((start, end))
    if len(spans) == 1:
        spans.extend([(680, 1000), (len(text)-200, len(text))])
    return ' … '.join(text[a:b] for a,b in spans)[:1550]
