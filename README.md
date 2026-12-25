# 口腔雷达

[浏览行业动态](https://romisuki.github.io/dental-radar/) · [追踪医院采购](https://romisuki.github.io/dental-radar/#bid) · [查看信源](https://romisuki.github.io/dental-radar/#sources) · [订阅 RSS](https://romisuki.github.io/dental-radar/feed.xml)

面向口腔行业从业者的中文资讯索引。保留有国内关联的高低分线索，重点回答：谁推出了什么产品或服务，医院与谁合作，哪些采购仍能跟进，科研走到了哪一步。

## 使用

- 用空格组合关键词，例如 `华西 先临`、`同济 空气消毒机`。可叠加来源、日期、标签、重要程度，按发布时间、分数、截止日或收录时间排序。收藏保存在当前浏览器。
- 标题打开详情、五项评分和原文入口。采购页区分意向、调研、单一来源、领标、报名、响应、变更、终止、成交和合同。仅有咨询时间、公示期或异议期时，不推算报名截止日。
- 项目优先按采购单位与编号关联。缺编号时仅连接短期内同院、标的一致、阶段无重复且无冲突编号的报道，标为同名线索。跨来源的联合实验室报道按明确出现的实验室名称关联。
- 所有时间按北京时间展示。未标完整发布日期的条目排在末尾，不计入近期动态。AI 摘要和项目关联供检索，参与条件、金额、分包及更正请核对原公告。

## 信源与评分

信源配置在 [`src/sources.py`](src/sources.py)。覆盖好的牙、中华口腔医学会、北大口腔、华西口腔、武大口腔、同济口腔、上海市政府采购网上的上海九院公告、中国政府采购网、时代天使、先临三维，以及巨潮资讯的通策医疗、美亚光电和爱迪特公告。

按各站公开列表增量采集，覆盖受列表深度、站方限流、详情可读性影响。全国关键词检索受限时补查中央和地方公开公告栏，页面显示相应状态。部分公众号链接只有标题，企业自述、初步研究和成交结果应区别看待。

按[评分说明](src/editor.md)使用独立的 GPT‑6.3 Astra Medium 会话。事件份量、信息增量、证据强度、影响范围和可行动性分别评 0–10 分，由程序按[八类权重](src/score.py)计算总分。重点 ≥ 80，关注 60–79，参考 < 60。评分衡量阅读优先级。

## 运行方式

站点是 GitHub Pages 的 `main:/docs` 静态目录，无需数据库或前端构建。仅预览已有数据时，在仓库根目录执行：

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

打开 <http://127.0.0.1:8000/>。网页仅加载本站静态资源；RSS 含最近 60 条有发布日期的文章。

发布端使用 Windows、Python 3.10、Chrome、Git 及本机 OpenCode V2 服务。依赖见 `requirements.txt`。预览无需登录；采集和评分仅供已配置并授权的发布端使用。

| 入口 | 作用 |
|---|---|
| `python -X utf8 src/collect.py` | 抓取公开列表、正文摘录、关联公告与可用性记录，可追加指定栏目 ID |
| `python -X utf8 src/score.py 10` | 最多处理十批未评或有变动的资料，缓存已评版本和回执 |
| `python -X utf8 src/build.py` | 校验公开字段、去重并生成 `docs/data.json` 和 `docs/feed.xml` |
| `python -X utf8 src/daily.py` | 经本地锁、工作区和远端检查后，采集、评分并提交推送这两份文件 |

每天北京时间 **05:00** 由发布端 OpenCode 定时执行 `daily.py`。电脑需开机且未休眠、联网，后台服务、OAuth 登录和 GitHub 推送权限需可用。站点本身由 GitHub 托管。

评分限定 `openai/gpt-6.3-astra#medium`、已授权的 OpenAI OAuth 连接和禁止调用工具的专用会话。每批随规则提交公开来源、日期、标题及必要摘录；长会话按上下文用量压缩。无可用额度时保留待评，不切换模型或使用 API Key。已提交但状态不明的批次按原消息 ID 核实，避免重复发送。

原始资料、评分缓存、会话、日志和推送回执均在被忽略的 `.local/` 内。更新异常时查看 `.local/logs/` 和 `.local/release.json`。上线后出现远端分歧会停止推送，不强制覆盖。

## 验证

```sh
python -X utf8 -m unittest discover -s tests -v
node tests/status.js
python -X utf8 tests/browser.py http://127.0.0.1:8000/
```

浏览器检查需要本机 Chrome、Playwright 和已启动的预览服务器。可将最后一个参数替换为发布站点 URL。

制作：段小段。代码许可与来源见 [LICENSE](LICENSE) 和 [NOTICE](NOTICE)，原文权利归各发布者。
