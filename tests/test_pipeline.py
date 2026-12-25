import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from build import link_projects, tender, verified_window
from collect import valid_url
from common import redact
from score import parse_reply, validate


class Workflow(unittest.TestCase):
    def test_cannot_promote_result_to_registration(self):
        item={'title':'设备采购结果公告','date':'2026-12-01','body':'公示期至2026年12月20日'}
        t=tender(item,dict(stage='采购',kind='报名',until='2026-12-20',proof=item['body'],budget='30万元'))
        self.assertEqual(t,{'stage':'成交'})

    def test_time_requires_original_evidence(self):
        proof='领标时间：2026年12月25日 至 2027年01月04日，下午12:00至17:00'
        proposal=dict(kind='领标',until='2027-01-04 17:00',proof=proof)
        self.assertEqual(verified_window(proposal,proof)['until'],proposal['until'])
        self.assertFalse(verified_window(proposal,proof.replace('04','09')))
        self.assertFalse(verified_window(dict(proposal,until='2027-01-03'),proof))
        self.assertFalse(verified_window(dict(proposal,proof='咨询时间'+proof),'咨询时间'+proof))

    def test_distinguish_recurring_announcements(self):
        def item(key,stage,code,source,stamp):
            return dict(id=key,date=stamp,source=source,tender=dict(project='设备维保服务',stage=stage,code=code))
        links = [item('a','采购','KQ-282','pkuss-tender','2026-12-01'),
                 item('b','成交','KQ-282','pkuss-tender','2026-12-09'),
                 item('c','采购','KQ-283','pkuss-tender','2026-12-05'),
                 item('d','采购','KQ-282','whuss-tender','2026-12-05')]
        link_projects(links)
        self.assertEqual(links[0]['next'],'b')
        self.assertEqual(links[1]['chain'],['a','b'])
        self.assertTrue(all('chain' not in x for x in links[2:]))

    def test_external_content(self):
        self.assertFalse(valid_url('whuss-news','https://www.whuss.com.evil.invalid/'))
        self.assertFalse(valid_url('pkuss-news','https://mp.weixin.qq.com/s/token?tracking=1'))
        self.assertFalse(valid_url('ccgp','https://example.org@www.ccgp.gov.cn/pr'))
        txt=redact('采购编号：0701-264106141211 联系电话：028-85503478 user@example.com')
        self.assertIn('0701-264106141211',txt)
        self.assertNotIn('85503478',txt)
        self.assertNotIn('@',txt)

    def test_wrong_scores_are_not_published(self):
        with self.assertRaises(ValueError):
            validate([1,'产品',[8,7,8,9,99],['新品'],'新产品已发布',{}])
        with self.assertRaises(ValueError):
            validate([1,'招标',[8,7,8,9,6],['采购'],'采购门诊设备',{'stage':'不明'}])

    def test_no_amount_bleed_between_contract_fields(self):
        row = dict(source='sh9',title='设备合同公告',date='2026-12-01',
                   body='合同编号：2026-12345 供应商（乙方）：测试有限公司 地址：略 2.合同金额（元）： 104000.00 3.履约期限')
        t = tender(row,{'stage':'合同'})
        self.assertEqual(t['winner'],'测试有限公司')
        self.assertEqual(t['amount'],'104000.00元')
        self.assertEqual(t['contract'],'2026-12345')

    def test_names_link_only_when_unambiguous(self):
        def notice(uid,stage,project,day):
            return dict(id=uid,source='tongji-dental-notice',date=day,tender=dict(stage=stage,project=project))
        a = notice('a','采购','空气消毒机40台','2026-11-24')
        b = notice('b','成交','空气消毒机','2026-12-04')
        link_projects([a,b])
        self.assertEqual(a['next'],'b')
        c = notice('c','采购','消毒设备','2026-11-01')
        d = notice('d','采购','消毒设备','2026-11-15')
        e = notice('e','成交','消毒设备','2026-12-01')
        link_projects([c,d,e])
        self.assertTrue(all('chain' not in x for x in [c,d,e]))

    def test_batch_order_and_bad_record_isolation(self):
        with self.assertRaises(ValueError):
            parse_reply('[[2,"排除",[],[],"",{}],[1,"排除",[],[],"",{}]]',2)
        records=parse_reply('[[1,"排除",[],[],"",{}],[2,"产品",[7],[],"",{}]]',2)
        self.assertEqual(records,{0:{'category':'排除'}})


if __name__=='__main__':
    unittest.main()
